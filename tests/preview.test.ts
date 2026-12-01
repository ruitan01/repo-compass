import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PREVIEW_MAX_BYTES,
  decodeText,
  isBinaryPath,
  isSafeRepoPath,
  latestRequest,
  parsePreviewParams,
  readWithLimit,
  splitLines,
} from "../src/lib/preview/validate.ts";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const params = (o: Record<string, string>) => parsePreviewParams(new URLSearchParams(o));

test("accepts a repository, a full commit SHA and a repository path", () => {
  assert.deepEqual(params({ repo: "vercel/swr", commit: SHA.toUpperCase(), path: "src/index.ts" }), {
    ok: true,
    repo: { owner: "vercel", name: "swr" },
    commit: SHA,
    path: "src/index.ts",
  });
  assert.equal(params({ repo: "https://github.com/vercel/swr", commit: SHA, path: "README.md" }).ok, true);
});

test("rejects malformed repositories, commits and missing paths", () => {
  assert.equal(params({ repo: "not a repo", commit: SHA, path: "a.ts" }).ok, false);
  assert.equal(params({ repo: "https://evil.example/a/b", commit: SHA, path: "a.ts" }).ok, false);
  assert.equal(params({ repo: "a/b", commit: "main", path: "a.ts" }).ok, false); // branch names aren't pinned
  assert.equal(params({ repo: "a/b", commit: SHA.slice(0, 7), path: "a.ts" }).ok, false);
  assert.equal(params({ repo: "a/b", commit: `${SHA}/../x`, path: "a.ts" }).ok, false);
  assert.equal(params({ repo: "a/b", commit: SHA }).ok, false);
});

test("rejects path traversal and malformed paths", () => {
  const bad = [
    "",
    "../secret",
    "src/../../etc/passwd",
    "a/./b",
    "./a",
    "/etc/passwd",
    "a//b",
    "a/",
    "a\\..\\b",
    "https://evil.example/x",
    "a\u0000.ts",
    "a\n.ts",
    "x".repeat(1025),
  ];
  for (const p of bad) assert.equal(isSafeRepoPath(p), false, JSON.stringify(p));
  for (const p of ["README.md", "src/index.ts", ".github/workflows/ci.yml", "docs/a b/c.md", "%2e%2e/literal-name", "..hidden/x"]) {
    assert.equal(isSafeRepoPath(p), true, p);
  }
});

test("known binary formats are rejected by extension", () => {
  for (const p of ["logo.png", "font.woff2", "app.wasm", "bun.lockb", "a.pdf", "lib.so", "dist.zip"]) assert.equal(isBinaryPath(p), true, p);
  for (const p of ["README.md", "src/a.ts", "package.json", ".env.example", "LICENSE", "styles.css", "image.svg.ts"]) {
    assert.equal(isBinaryPath(p), false, p);
  }
});

test("content with NUL bytes or invalid UTF-8 is treated as binary", () => {
  const enc = new TextEncoder();
  assert.equal(decodeText(enc.encode("hello ✓ 世界")), "hello ✓ 世界");
  assert.equal(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69])), "hi"); // BOM dropped
  assert.equal(decodeText(new Uint8Array([0x68, 0x00, 0x69])), null);
  assert.equal(decodeText(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), null); // PNG header
  assert.equal(decodeText(new Uint8Array([0x68, 0xc3, 0x28])), null); // invalid UTF-8 sequence
  assert.equal(decodeText(new Uint8Array()), "");
});

function streamOf(chunks: number[], chunkSize: number, onCancel?: () => void) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= chunks.length) return controller.close();
      controller.enqueue(new Uint8Array(chunkSize).fill(chunks[i++]));
    },
    cancel: onCancel,
  });
}

test("reads at most the size limit and cancels the upstream stream beyond it", async () => {
  const small = await readWithLimit(streamOf([97, 98], 4), 8);
  assert.equal(small.ok, true);
  assert.deepEqual(small.ok && [...small.bytes], [97, 97, 97, 97, 98, 98, 98, 98]);

  let cancelled = false;
  const big = await readWithLimit(streamOf([1, 1, 1, 1, 1], 100 * 1024, () => (cancelled = true)), PREVIEW_MAX_BYTES);
  assert.deepEqual(big, { ok: false, reason: "too_large" });
  assert.equal(cancelled, true);
  assert.equal(PREVIEW_MAX_BYTES, 256 * 1024);
});

test("unsafe HTML is kept as literal text lines (it is rendered as escaped text)", () => {
  const html = '<script>alert("x")</script>\r\n<img src=x onerror=alert(1)>\n<!-- c -->\n';
  assert.deepEqual(splitLines(html), ['<script>alert("x")</script>', "<img src=x onerror=alert(1)>", "<!-- c -->"]);
  assert.deepEqual(splitLines(""), [""]);
  assert.deepEqual(splitLines("a\rb"), ["a", "b"]);
});

test("only the latest preview request may show its response", () => {
  const guard = latestRequest();
  const first = guard.begin(); // e.g. README.md
  const second = guard.begin(); // the user switched to src/index.ts
  assert.equal(guard.isCurrent(first), false); // README's late response is ignored
  assert.equal(guard.isCurrent(second), true);
  guard.cancel(); // preview closed or repository switched
  assert.equal(guard.isCurrent(second), false);
});
