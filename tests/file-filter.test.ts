import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_AUTO_EXPAND_MATCHES,
  NO_FILTER,
  ancestors,
  filterEntries,
  highlightParts,
  isFilterActive,
  matchesFilter,
  pruneTree,
  searchTerms,
} from "../src/lib/file-filter.ts";
import { buildFileTree } from "../src/lib/file-tree.ts";
import type { TreeEntry } from "../src/lib/github/types.ts";

const entries: TreeEntry[] = [
  { path: "README.md", type: "file", size: 1 },
  { path: "AGENTS.md", type: "file", size: 1 },
  { path: "src", type: "dir" },
  { path: "src/index.ts", type: "file", size: 1 },
  { path: "src/Button.tsx", type: "file", size: 1 },
  { path: "src/button.css", type: "file", size: 1 },
  { path: "src/types.d.ts", type: "file", size: 1 },
  { path: "src/hooks", type: "dir" },
  { path: "src/hooks/useButton.ts", type: "file", size: 1 },
  { path: "src/hooks/useButton.test.ts", type: "file", size: 1 },
  { path: "test", type: "dir" },
  { path: "test/utils.ts", type: "file", size: 1 },
  { path: "scripts/build.js", type: "file", size: 1 },
  { path: "vendor/lib", type: "submodule" },
];

const paths = (f = NO_FILTER) => filterEntries(entries, f).entries.map((e) => e.path);

test("search terms are lower-cased and split on whitespace", () => {
  assert.deepEqual(searchTerms("  Hooks   USE "), ["hooks", "use"]);
  assert.deepEqual(searchTerms("   "), []);
  assert.equal(isFilterActive(NO_FILTER), false);
  assert.equal(isFilterActive({ ...NO_FILTER, query: " " }), false);
  assert.equal(isFilterActive({ ...NO_FILTER, query: "a" }), true);
  assert.equal(isFilterActive({ ...NO_FILTER, hideTests: true }), true);
});

test("matches file names and full paths, case-insensitively, with every term", () => {
  assert.deepEqual(paths({ ...NO_FILTER, query: "button" }), [
    "src/Button.tsx",
    "src/button.css",
    "src/hooks/useButton.ts",
    "src/hooks/useButton.test.ts",
  ]);
  // Folder names in the path count.
  assert.deepEqual(paths({ ...NO_FILTER, query: "HOOKS" }), ["src/hooks/useButton.ts", "src/hooks/useButton.test.ts"]);
  // All terms must match, in any order.
  assert.deepEqual(paths({ ...NO_FILTER, query: "test hooks" }), ["src/hooks/useButton.test.ts"]);
  assert.deepEqual(paths({ ...NO_FILTER, query: "src/hooks/use" }), ["src/hooks/useButton.ts", "src/hooks/useButton.test.ts"]);
  assert.deepEqual(paths({ ...NO_FILTER, query: "nothing-like-this" }), []);
  // Submodules match by name for a text search.
  assert.deepEqual(paths({ ...NO_FILTER, query: "vendor" }), ["vendor/lib"]);
});

test("filters: TypeScript sources only (no .d.ts, no CSS/JS/docs) and hide tests", () => {
  assert.deepEqual(paths({ ...NO_FILTER, tsOnly: true }), [
    "src/index.ts",
    "src/Button.tsx",
    "src/hooks/useButton.ts",
    "src/hooks/useButton.test.ts",
    "test/utils.ts",
  ]);
  assert.deepEqual(paths({ ...NO_FILTER, tsOnly: true, hideTests: true }), ["src/index.ts", "src/Button.tsx", "src/hooks/useButton.ts"]);
  // Filters drop submodules; hiding tests keeps non-test docs.
  assert.ok(!paths({ ...NO_FILTER, hideTests: true }).includes("vendor/lib"));
  assert.ok(paths({ ...NO_FILTER, hideTests: true }).includes("AGENTS.md"));
  // Filters and search combine.
  assert.deepEqual(paths({ query: "button", tsOnly: true, hideTests: true }), ["src/Button.tsx", "src/hooks/useButton.ts"]);
  assert.equal(matchesFilter("src/a.test.ts", [], { tsOnly: false, hideTests: true }), false);
});

test("counts matching files out of all files and lists folders to expand", () => {
  const r = filterEntries(entries, { ...NO_FILTER, query: "usebutton" });
  assert.equal(r.matched, 2);
  assert.equal(r.total, 10); // files only: dirs and the submodule aren't counted
  assert.deepEqual(r.expand.sort(), ["src", "src/hooks"]);
  assert.equal(r.paths.has("src/hooks/useButton.ts"), true);
  assert.equal(r.tooManyToExpand, false);
  // Filters alone don't change which folders are open.
  assert.deepEqual(filterEntries(entries, { ...NO_FILTER, tsOnly: true }).expand, []);
});

test("very broad searches don't expand every folder", () => {
  const many: TreeEntry[] = Array.from({ length: MAX_AUTO_EXPAND_MATCHES + 1 }, (_, i) => ({ path: `d${i}/file${i}.ts`, type: "file" }));
  const r = filterEntries(many, { ...NO_FILTER, query: "file" });
  assert.equal(r.matched, MAX_AUTO_EXPAND_MATCHES + 1);
  assert.equal(r.tooManyToExpand, true);
  assert.deepEqual(r.expand, []);
});

test("pruning the sorted tree keeps order and folders that contain matches", () => {
  const { root } = buildFileTree(entries);
  const r = filterEntries(entries, { ...NO_FILTER, query: "button" });
  const pruned = pruneTree(root, r.paths);
  // Same result as rebuilding a tree from the matches, without sorting again.
  assert.deepEqual(pruned, buildFileTree(r.entries).root);
  assert.deepEqual(pruned.map((n) => n.path), ["src"]);
  // Untouched subtrees are reused as-is.
  const all = pruneTree(root, new Set(entries.map((e) => e.path)));
  assert.equal(all.find((n) => n.path === "src"), root.find((n) => n.path === "src"));
  assert.deepEqual(pruneTree(root, new Set()), []);
});

test("ancestors and name highlighting", () => {
  assert.deepEqual(ancestors("a/b/c.ts"), ["a", "a/b"]);
  assert.deepEqual(ancestors("c.ts"), []);
  assert.deepEqual(highlightParts("useButton.test.ts", ["button", "test"]), [
    { text: "use", match: false },
    { text: "Button", match: true },
    { text: ".", match: false },
    { text: "test", match: true },
    { text: ".ts", match: false },
  ]);
  assert.deepEqual(highlightParts("index.ts", []), [{ text: "index.ts", match: false }]);
  // Terms that only match the folder don't highlight anything in the name.
  assert.deepEqual(highlightParts("index.ts", ["hooks"]), [{ text: "index.ts", match: false }]);
});
