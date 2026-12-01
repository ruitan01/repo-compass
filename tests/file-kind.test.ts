import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryLabel, fileCategory, fileStatus } from "../src/lib/analysis/file-kind.ts";
import { isTestPath } from "../src/lib/analysis/sources.ts";
import type { ImportAnalysis } from "../src/lib/analysis/types.ts";

test("classifies files by name and extension", () => {
  const cases: Array<[string, string]> = [
    ["src/index.ts", "source"],
    ["app/page.tsx", "source"],
    ["next.config.ts", "source"], // TypeScript config is analyzed like any source
    ["foo.test.tsx", "source"],
    ["types/global.d.ts", "declaration"],
    ["node_modules/x/index.ts", "generated"],
    ["dist/index.js", "generated"],
    ["AGENTS.md", "documentation"],
    ["CLAUDE.md", "documentation"],
    ["README.md", "documentation"],
    ["readme", "documentation"],
    ["LICENSE", "documentation"],
    ["docs/guide/intro.mdx", "documentation"],
    ["package.json", "config"],
    ["pnpm-lock.yaml", "config"],
    ["tsconfig.json", "config"],
    ["tsconfig.base.json", "config"],
    ["jest.config.js", "config"],
    [".eslintrc.json", "config"],
    [".npmrc", "config"],
    [".gitignore", "config"],
    [".env.example", "config"],
    [".github/workflows/ci.yml", "config"],
    [".github/ISSUE_TEMPLATE/bug.md", "config"],
    ["requirements.txt", "config"],
    ["src/legacy.js", "unsupported_source"],
    ["scripts/build.mjs", "unsupported_source"],
    ["tools/gen.py", "unsupported_source"],
    ["src/styles.css", "style"],
    ["data/users.json", "data"],
    ["public/logo.svg", "asset"],
    ["fonts/inter.woff2", "asset"],
    ["Something.unknown", "other"],
  ];
  for (const [path, expected] of cases) assert.equal(fileCategory(path), expected, path);
});

test("labels name the language of unsupported sources", () => {
  assert.equal(categoryLabel("src/a.js"), "JavaScript file");
  assert.equal(categoryLabel("x.py"), "Python file");
  assert.equal(categoryLabel("x.zig"), "Source file");
  assert.equal(categoryLabel("AGENTS.md"), "Documentation file");
  assert.equal(categoryLabel("package.json"), "Configuration file");
});

test("detects test files by folder or name", () => {
  for (const p of ["test/utils.tsx", "src/__tests__/a.ts", "a.test.ts", "b.spec.tsx", "c.stories.tsx", "e2e/x.ts", "src/x.test.js"]) {
    assert.equal(isTestPath(p), true, p);
  }
  for (const p of ["src/index.ts", "src/testing-utils.ts", "docs/README.md", "src/contest.ts"]) {
    assert.equal(isTestPath(p), false, p);
  }
});

function analysis(overrides: Partial<ImportAnalysis> = {}): ImportAnalysis {
  return {
    status: "ok",
    commit: "c",
    imports: { "src/a.ts": [], "src/b.ts": [] },
    importedBy: {},
    skipped: { "src/huge.ts": "too_large", "src/gone.ts": "fetch_failed" },
    stats: {
      sourceFiles: 5,
      analyzedFiles: 2,
      skippedFiles: 2,
      overLimit: 1,
      internalEdges: 0,
      unresolved: 0,
      aliasResolved: 0,
      configFiles: 0,
      durationMs: 1,
    },
    aliasConfigs: [],
    limits: { maxFiles: 800, maxFileBytes: 262144, maxTotalBytes: 12582912 },
    treeTruncated: false,
    packageEntries: [],
    ...overrides,
  };
}

test("distinguishes analyzed, skipped, over-limit and non-analyzable files", () => {
  const data = analysis();
  assert.deepEqual(fileStatus("src/a.ts", data), { kind: "analyzed" });
  assert.deepEqual(fileStatus("src/huge.ts", data), { kind: "skipped", reason: "too_large" });
  assert.deepEqual(fileStatus("src/gone.ts", data), { kind: "skipped", reason: "fetch_failed" });
  assert.deepEqual(fileStatus("src/later.ts", data), { kind: "over_limit" });
  assert.deepEqual(fileStatus("AGENTS.md", data), { kind: "not_analyzable" });
  assert.deepEqual(fileStatus("src/a.js", data), { kind: "not_analyzable" });
  assert.deepEqual(fileStatus("README.md", analysis({ status: "unsupported" })), { kind: "unsupported_repo" });
});
