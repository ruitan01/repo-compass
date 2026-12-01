// Regression tests for the final security pass (SECURITY_PASS.md). GitHub is
// replaced by an in-memory fake, so these tests make no network requests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeRepoImports, MAX_CONCURRENT_ANALYSES } from "../src/lib/analysis/analyze.ts";
import { getFileText, getRepoTree } from "../src/lib/github/index.ts";
import { getFilePreview } from "../src/lib/preview/preview.ts";

const COMMIT = "a".repeat(40);
const OTHER_COMMIT = "b".repeat(40);

interface FakeRepo {
  visibility: "public" | "private" | "internal";
  files: Record<string, string>;
  /** If set, tree requests wait for this promise. */
  holdTree?: Promise<void>;
  /** If set, every API request answers with this rate-limit response. */
  rateLimitedUntil?: number;
}

const repos = new Map<string, FakeRepo>();
const calls: Array<{ url: URL; init?: RequestInit }> = [];
let heldTrees = 0;

function addRepo(fullName: string, repo: FakeRepo) {
  repos.set(fullName.toLowerCase(), repo);
  return { owner: fullName.split("/")[0], name: fullName.split("/")[1] };
}

const callsFor = (fullName: string, part = "") =>
  calls.filter((c) => c.url.pathname.toLowerCase().includes(`/${fullName.toLowerCase()}${part}`)).length;

globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  calls.push({ url, init });
  const notFound = () => new Response("{}", { status: 404 });

  if (url.host === "api.github.com") {
    const m = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
    const repo = m && repos.get(`${m[1]}/${m[2]}`.toLowerCase());
    if (!m || !repo) return notFound();
    if (repo.rateLimitedUntil) {
      return new Response("{}", {
        status: 403,
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(repo.rateLimitedUntil / 1000)) },
      });
    }
    const rest = m[3] ?? "";
    if (rest === "") {
      return Response.json({
        name: m[2],
        full_name: `${m[1]}/${m[2]}`,
        owner: { login: m[1] },
        description: null,
        html_url: `https://github.com/${m[1]}/${m[2]}`,
        default_branch: "main",
        stargazers_count: 0,
        private: repo.visibility === "private",
        visibility: repo.visibility,
      });
    }
    if (rest.startsWith("/commits/")) return new Response(COMMIT);
    if (rest.startsWith("/git/trees/")) {
      if (rest.split("/")[3] !== COMMIT) return new Response("{}", { status: 422 });
      if (repo.holdTree) {
        heldTrees++;
        await repo.holdTree;
      }
      const tree = Object.entries(repo.files).map(([path, text]) => ({ path, type: "blob", size: Buffer.byteLength(text) }));
      return Response.json({ sha: COMMIT, truncated: false, tree });
    }
    return notFound();
  }

  if (url.host === "raw.githubusercontent.com") {
    const [owner, name, sha, ...path] = url.pathname.slice(1).split("/").map(decodeURIComponent);
    const text = repos.get(`${owner}/${name}`.toLowerCase())?.files[path.join("/")];
    return sha === COMMIT && text !== undefined ? new Response(text) : notFound();
  }
  return notFound();
};

const TS_FILES = { "src/index.ts": 'import { b } from "./b";\n', "src/b.ts": "export const b = 1;\n" };

for (const visibility of ["private", "internal"] as const) {
  test(`import analysis with an explicit commit refuses a ${visibility} repository`, async () => {
    const repo = addRepo(`acme/${visibility}-analysis`, { visibility, files: TS_FILES });
    await assert.rejects(analyzeRepoImports(repo, COMMIT), { code: "not_found", status: 404 });
    // Nothing about the repository's contents was requested.
    assert.equal(callsFor(`acme/${visibility}-analysis`, "/git/trees"), 0);
    assert.equal(calls.filter((c) => c.url.host === "raw.githubusercontent.com" && c.url.pathname.includes(`${visibility}-analysis`)).length, 0);
  });

  test(`file preview refuses a ${visibility} repository`, async () => {
    const repo = addRepo(`acme/${visibility}-preview`, { visibility, files: TS_FILES });
    await assert.rejects(getFilePreview(repo, COMMIT, "src/b.ts"), { code: "not_found", status: 404 });
    assert.equal(callsFor(`acme/${visibility}-preview`, "/git/trees"), 0);
  });

  test(`the tree route's loader refuses a ${visibility} repository`, async () => {
    const repo = addRepo(`acme/${visibility}-tree`, { visibility, files: TS_FILES });
    await assert.rejects(getRepoTree(repo), { code: "not_found", status: 404 });
  });
}

test("cached analysis and preview are refused once a repository turns private (after the 5-minute metadata TTL)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const fake: FakeRepo = { visibility: "public", files: TS_FILES };
  const repo = addRepo("acme/turns-private", fake);

  const analysis = await analyzeRepoImports(repo, COMMIT);
  assert.equal(analysis.status, "ok");
  const preview = await getFilePreview(repo, COMMIT, "src/b.ts");
  assert.equal(preview.status, "ok");

  fake.visibility = "private";
  // Documented limitation: within the metadata TTL the old answer stands.
  await analyzeRepoImports(repo, COMMIT);
  t.mock.timers.tick(5 * 60_000 + 1);

  await assert.rejects(analyzeRepoImports(repo, COMMIT), { code: "not_found" });
  await assert.rejects(getFilePreview(repo, COMMIT, "src/b.ts"), { code: "not_found" });
});

test("preview cache keys keep file paths case-sensitive", async () => {
  const repo = addRepo("acme/Case-Paths", { visibility: "public", files: { "README.md": "upper", "readme.md": "lower" } });
  const upper = await getFilePreview(repo, COMMIT, "README.md");
  const lower = await getFilePreview(repo, COMMIT, "readme.md");
  assert.deepEqual([upper.path, upper.status === "ok" && upper.text], ["README.md", "upper"]);
  assert.deepEqual([lower.path, lower.status === "ok" && lower.text], ["readme.md", "lower"]);
  // Owner and repository names are still case-insensitive.
  const again = await getFilePreview({ owner: "ACME", name: "case-paths" }, COMMIT, "readme.md");
  assert.equal(again.status === "ok" && again.text, "lower");
});

test("a missing repository is remembered briefly instead of asking GitHub every time", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const missing = { owner: "acme", name: "does-not-exist" };
  await assert.rejects(getRepoTree(missing), { code: "not_found" });
  await assert.rejects(getRepoTree(missing), { code: "not_found" });
  assert.equal(callsFor("acme/does-not-exist"), 1);
  t.mock.timers.tick(2 * 60_000 + 1);
  await assert.rejects(getRepoTree(missing), { code: "not_found" });
  assert.equal(callsFor("acme/does-not-exist"), 2);
});

test("a commit that isn't in the repository is remembered briefly", async () => {
  const repo = addRepo("acme/unknown-commit", { visibility: "public", files: TS_FILES });
  await assert.rejects(analyzeRepoImports(repo, OTHER_COMMIT), { code: "not_found" });
  await assert.rejects(analyzeRepoImports(repo, OTHER_COMMIT), { code: "not_found" });
  assert.equal(callsFor("acme/unknown-commit", "/git/trees"), 1);
});

test("uncached analyses beyond the concurrency cap fail fast with 'busy' and are not cached", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  heldTrees = 0;
  const running = Array.from({ length: MAX_CONCURRENT_ANALYSES }, (_, i) =>
    analyzeRepoImports(addRepo(`acme/busy-${i}`, { visibility: "public", files: TS_FILES, holdTree: gate }), COMMIT),
  );
  while (heldTrees < MAX_CONCURRENT_ANALYSES) await new Promise((r) => setImmediate(r));

  const extra = addRepo("acme/busy-extra", { visibility: "public", files: TS_FILES });
  await assert.rejects(analyzeRepoImports(extra, COMMIT), { code: "busy", status: 503 });

  release();
  for (const result of await Promise.all(running)) assert.equal(result.status, "ok");
  assert.equal((await analyzeRepoImports(extra, COMMIT)).status, "ok");
});

test("analysis downloads are bounded and refuse redirects", async () => {
  const repo = addRepo("acme/bounded", { visibility: "public", files: { "big.ts": "x".repeat(100), "small.ts": "ok" } });
  assert.equal(await getFileText(repo, COMMIT, "big.ts", 10), null);
  assert.equal(await getFileText(repo, COMMIT, "small.ts", 10), "ok");
  const raw = calls.filter((c) => c.url.host === "raw.githubusercontent.com" && c.url.pathname.includes("/bounded/"));
  assert.ok(raw.length === 2 && raw.every((c) => c.init?.redirect === "error"));
});

test("after GitHub reports the rate limit as exhausted, no further API calls are made until the reset", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const limited = addRepo("acme/limited", { visibility: "public", files: {}, rateLimitedUntil: Date.now() + 60_000 });
  const other = addRepo("acme/after-limit", { visibility: "public", files: TS_FILES });

  await assert.rejects(getRepoTree(limited), { code: "rate_limited", status: 429 });
  const before = calls.length;
  await assert.rejects(getRepoTree(other), { code: "rate_limited" });
  assert.equal(calls.length, before);

  t.mock.timers.tick(60_001);
  // A successful call after the reset clears the pause for later tests.
  assert.equal((await getRepoTree(other)).commit, COMMIT);
});
