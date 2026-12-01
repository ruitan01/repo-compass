import "server-only";

import { ExpiringMap, HOUR, MINUTE, PromiseCache } from "../cache.ts";
import { readWithLimit } from "../preview/validate.ts";
import type { GitHubErrorCode, RepoRef, RepoSummary, RepoTree, TreeEntry } from "./types";

const API_BASE = "https://api.github.com";

/**
 * The same message for every unavailable repository. A 404 can mean a typo, a
 * renamed or deleted repository, or a private one; private repositories also
 * get this message so the app never reveals whether one exists.
 */
function notFoundMessage(fullName: string): string {
  return `GitHub couldn't find a public repository named "${fullName}". Check the owner and name. Repo Compass can only open public repositories, so private repositories show this message too.`;
}
const RAW_BASE = "https://raw.githubusercontent.com";
const REQUEST_TIMEOUT_MS = 15_000;

export class GitHubError extends Error {
  readonly code: GitHubErrorCode;
  /** HTTP status to return to our own client. */
  readonly status: number;

  constructor(code: GitHubErrorCode, message: string, status: number) {
    super(message);
    this.name = "GitHubError";
    this.code = code;
    this.status = status;
  }
}

// Repository metadata and branch heads can change, so they're cached briefly.
// Trees are addressed by commit SHA and never change, so they're kept longer.
const summaryCache = new PromiseCache<RepoSummary>(200);
const headCache = new PromiseCache<string | null>(200);
const treeCache = new PromiseCache<Omit<RepoTree, "repo" | "ref">>(30);

// Availability safeguards. All of these live in this server process only:
// they are not a global rate limit across serverless instances.
//
// "Not found" answers (missing, private or internal repositories, and commits
// that aren't in a repository) are remembered briefly, so repeating the same
// bad request doesn't spend GitHub API quota each time.
const NOT_FOUND_TTL = 2 * MINUTE;
const notFoundCache = new ExpiringMap<GitHubError>(500);
// Once GitHub reports the rate limit as exhausted, stop calling it until the
// reported reset time (at most 15 minutes ahead).
const MAX_RATE_LIMIT_PAUSE = 15 * MINUTE;
let rateLimited: { until: number; error: GitHubError } | null = null;

/** Run a lookup, remembering a not_found failure for NOT_FOUND_TTL. */
function withNotFoundCache<T>(key: string, load: () => Promise<T>): Promise<T> {
  const known = notFoundCache.get(key);
  if (known) return Promise.reject(known);
  const result = load();
  result.catch((err) => {
    if (err instanceof GitHubError && err.code === "not_found") notFoundCache.set(key, err, NOT_FOUND_TTL);
  });
  return result;
}

function headers(accept = "application/vnd.github+json"): HeadersInit {
  const h: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "repo-compass",
  };
  // Optional: raises the rate limit from 60/hour (per IP) to 5,000/hour.
  const token = process.env.GITHUB_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    throw new GitHubError(
      "network_error",
      timedOut ? "GitHub took too long to respond. Please try again." : "Could not reach GitHub. Check your connection and try again.",
      502,
    );
  }
}

/**
 * Low-level GET against the GitHub REST API with error mapping.
 * Returns `null` for HTTP 409, which GitHub uses for "Git Repository is empty".
 */
async function githubGet(path: string, repo: RepoRef, accept?: string): Promise<Response | null> {
  if (rateLimited) {
    if (Date.now() < rateLimited.until) throw rateLimited.error;
    rateLimited = null;
  }
  const res = await send(`${API_BASE}${path}`, { headers: headers(accept) });
  if (res.ok) return res;
  if (res.status === 409) return null;

  const fullName = `${repo.owner}/${repo.name}`;
  const remaining = res.headers.get("x-ratelimit-remaining");

  if (res.status === 404) {
    throw new GitHubError(
      "not_found",
      notFoundMessage(fullName),
      404,
    );
  }
  if (res.status === 429 || (res.status === 403 && remaining === "0")) {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    const when = Number.isFinite(reset) && reset > 0
      ? ` Try again after ${new Date(reset * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}.`
      : " Try again later.";
    const error = new GitHubError("rate_limited", `GitHub API rate limit reached.${when}`, 429);
    const now = Date.now();
    const until = Number.isFinite(reset) && reset * 1000 > now ? reset * 1000 : now + MINUTE;
    rateLimited = { until: Math.min(until, now + MAX_RATE_LIMIT_PAUSE), error };
    throw error;
  }
  if (res.status === 422) {
    // GitHub's answer for a commit SHA that doesn't exist in this repository.
    throw new GitHubError("not_found", `That commit isn't part of "${fullName}".`, 404);
  }
  if (res.status === 401) {
    throw new GitHubError("unauthorized", "Repo Compass's GitHub token was rejected by GitHub. If you run this deployment, check the GITHUB_TOKEN environment variable.", 502);
  }
  throw new GitHubError("upstream_error", `GitHub returned an unexpected error (HTTP ${res.status}).`, 502);
}

const repoPath = (r: RepoRef) => `/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`;
const cacheKey = (r: RepoRef) => `${r.owner}/${r.name}`.toLowerCase();

interface GitHubRepoResponse {
  name: string;
  full_name: string;
  owner: { login: string };
  description: string | null;
  html_url: string;
  default_branch: string;
  stargazers_count: number;
  private?: boolean;
  visibility?: string;
}

interface GitHubTreeResponse {
  sha: string;
  truncated: boolean;
  tree: Array<{ path: string; type: "blob" | "tree" | "commit"; size?: number }>;
}

/**
 * Repository metadata, and the public-only gate: throws not_found for missing,
 * private and internal repositories. Every route calls this before returning
 * any repository data, cached or not, so a repository that becomes private is
 * refused within the metadata TTL (5 minutes).
 */
export function getRepoSummary(repo: RepoRef): Promise<RepoSummary> {
  return withNotFoundCache(`repo:${cacheKey(repo)}`, () => summaryCache.getOrCreate(cacheKey(repo), 5 * MINUTE, async () => {
    const res = await githubGet(repoPath(repo), repo);
    if (!res) throw new GitHubError("upstream_error", "GitHub returned an unexpected response.", 502);
    const body = (await res.json()) as GitHubRepoResponse;
    // Public repositories only, even if the server token could read more.
    if (body.private || (body.visibility && body.visibility !== "public")) {
      throw new GitHubError(
        "not_found",
        notFoundMessage(`${repo.owner}/${repo.name}`),
        404,
      );
    }
    return {
      owner: body.owner.login,
      name: body.name,
      fullName: body.full_name,
      description: body.description,
      htmlUrl: body.html_url,
      defaultBranch: body.default_branch,
      stars: body.stargazers_count,
    };
  }));
}

/** Resolve a branch to its current commit SHA, or null if the repository is empty. */
function getHeadCommit(repo: RepoRef, branch: string): Promise<string | null> {
  return headCache.getOrCreate(`${cacheKey(repo)}#${branch}`, MINUTE, async () => {
    const ref = branch.split("/").map(encodeURIComponent).join("/");
    const res = await githubGet(`${repoPath(repo)}/commits/${ref}`, repo, "application/vnd.github.sha");
    return res ? (await res.text()).trim() : null;
  });
}

const TYPE_MAP = { blob: "file", tree: "dir", commit: "submodule" } as const;

/** Fetch the recursive file tree at a specific commit. Cached by commit SHA. */
export function getTreeAtCommit(repo: RepoRef, commit: string): Promise<Omit<RepoTree, "repo" | "ref">> {
  const key = `${cacheKey(repo)}@${commit}`;
  return withNotFoundCache(`tree:${key}`, () => treeCache.getOrCreate(key, 6 * HOUR, async () => {
    const res = await githubGet(`${repoPath(repo)}/git/trees/${commit}?recursive=1`, repo);
    if (!res) return { commit, entries: [], truncated: false };
    const body = (await res.json()) as GitHubTreeResponse;
    const entries: TreeEntry[] = body.tree.map((item) => ({
      path: item.path,
      type: TYPE_MAP[item.type],
      ...(item.type === "blob" && item.size !== undefined ? { size: item.size } : {}),
    }));
    return { commit, entries, truncated: body.truncated };
  }));
}

/**
 * Fetch the full recursive file tree of a public repository's default branch.
 * Cold cost: 3 GitHub API calls (metadata, branch head, tree).
 */
export async function getRepoTree(repo: RepoRef): Promise<RepoTree> {
  const summary = await getRepoSummary(repo);
  const ref = summary.defaultBranch;
  const commit = await getHeadCommit(summary, ref);
  if (!commit) return { repo: summary, ref, commit: "", entries: [], truncated: false };
  const tree = await getTreeAtCommit(summary, commit);
  return { repo: summary, ref, ...tree };
}

/**
 * Fetch a file's text at a commit from raw.githubusercontent.com. This does
 * not count against the REST API rate limit. Reads at most `maxBytes` and
 * refuses redirects (see getFileBytes). Returns null on any failure, or if
 * the file is larger than `maxBytes`, so callers can skip the file.
 */
export async function getFileText(repo: RepoRef, commit: string, path: string, maxBytes: number): Promise<string | null> {
  try {
    const read = await getFileBytes(repo, commit, path, maxBytes);
    return read.ok ? new TextDecoder().decode(read.bytes) : null;
  } catch {
    return null;
  }
}

/** raw.githubusercontent.com URL for a file at a commit; every segment is encoded. */
function rawUrl(repo: RepoRef, commit: string, path: string): string {
  return `${RAW_BASE}/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}/${encodeURIComponent(commit)}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

/**
 * Download a file's bytes at a commit from raw.githubusercontent.com, reading
 * at most `maxBytes` (the stream is cancelled beyond that). Sends no
 * credentials: raw files of public repositories need none. Throws GitHubError
 * for network and upstream failures.
 */
export async function getFileBytes(
  repo: RepoRef,
  commit: string,
  path: string,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: "too_large" }> {
  const res = await send(rawUrl(repo, commit, path), { headers: { "User-Agent": "repo-compass" }, redirect: "error" });
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {});
    throw new GitHubError(
      res.status === 404 ? "not_found" : "upstream_error",
      res.status === 404 ? "GitHub couldn't find this file at this commit." : `GitHub returned an unexpected error (HTTP ${res.status}).`,
      res.status === 404 ? 404 : 502,
    );
  }
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body.cancel().catch(() => {});
    return { ok: false, reason: "too_large" };
  }
  return readWithLimit(res.body, maxBytes);
}
