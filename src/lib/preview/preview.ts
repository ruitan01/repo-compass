import "server-only";

import { HOUR, PromiseCache } from "../cache.ts";
import { GitHubError, getFileBytes, getRepoSummary, getTreeAtCommit } from "../github/index.ts";
import type { RepoRef } from "../github/types";
import type { FilePreview } from "./types";
import { decodeText, isBinaryPath, isSafeRepoPath, PREVIEW_MAX_BYTES } from "./validate.ts";

// Content is addressed by commit SHA, so it never changes. Failures are never
// cached (PromiseCache drops rejected promises). 40 × 256 KiB of text (about
// 20 MB as JavaScript strings) at most.
const previewCache = new PromiseCache<FilePreview>(40);

/**
 * Preview one file of a public repository at a pinned commit. The path must
 * be a file in the repository's own tree at that commit; the client's view of
 * the tree is never trusted.
 */
export async function getFilePreview(repo: RepoRef, commit: string, path: string): Promise<FilePreview> {
  if (!/^[0-9a-f]{40}$/.test(commit) || !isSafeRepoPath(path)) {
    throw new GitHubError("invalid_input", "Invalid commit or file path.", 400);
  }
  // The public-only gate runs before the cache lookup, so a cached preview is
  // never returned for a repository that has since become private or internal.
  await getRepoSummary(repo);
  // GitHub owner and repository names are case-insensitive; file paths are not.
  const key = `${repo.owner}/${repo.name}`.toLowerCase() + `@${commit}:${path}`;
  return previewCache.getOrCreate(key, 6 * HOUR, () => loadPreview(repo, commit, path));
}

async function loadPreview(repo: RepoRef, commit: string, path: string): Promise<FilePreview> {
  // Throws for a commit that isn't in this repository.
  const tree = await getTreeAtCommit(repo, commit);
  const entry = tree.entries.find((e) => e.path === path);
  if (!entry || entry.type !== "file") {
    throw new GitHubError("not_found", "This file isn't part of the repository at this commit.", 404);
  }

  const size = entry.size ?? 0;
  if (size > PREVIEW_MAX_BYTES) return { status: "too_large", path, size, limit: PREVIEW_MAX_BYTES };
  if (isBinaryPath(path)) return { status: "binary", path, size };

  const read = await getFileBytes(repo, commit, path, PREVIEW_MAX_BYTES);
  if (!read.ok) return { status: "too_large", path, size, limit: PREVIEW_MAX_BYTES };
  const text = decodeText(read.bytes);
  if (text === null) return { status: "binary", path, size: read.bytes.byteLength };
  return { status: "ok", path, size: read.bytes.byteLength, text };
}
