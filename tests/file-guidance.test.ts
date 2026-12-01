import { test } from "node:test";
import assert from "node:assert/strict";
import { describeFile, recommendStartingPoints, suggestNextFiles } from "../src/lib/analysis/file-guidance.ts";
import type { ImportAnalysis, ImportRef } from "../src/lib/analysis/types.ts";

const ref = (specifier: string, resolved: string | null): ImportRef => ({
  specifier,
  resolved,
  kind: resolved ? "relative" : "package",
  typeOnly: false,
  reexport: false,
  line: 1,
});

function analysis(overrides: Partial<ImportAnalysis> = {}): ImportAnalysis {
  return {
    status: "ok",
    commit: "c",
    imports: {
      "src/index.ts": [ref("./core", "src/core.ts"), ref("./util", "src/util.ts")],
      "src/core.ts": [ref("./util", "src/util.ts"), ref("./styles.css", "src/styles.css")],
      "src/util.ts": [ref("react", null)],
      "src/lonely.ts": [ref("react", null)],
      "src/deep/a.ts": [ref("../util", "src/util.ts")],
      "test/helpers.ts": [ref("../src/util", "src/util.ts")],
    },
    importedBy: {
      "src/core.ts": ["src/index.ts"],
      "src/util.ts": ["src/core.ts", "src/deep/a.ts", "src/index.ts", "test/helpers.ts"],
      "src/styles.css": ["src/core.ts"],
    },
    skipped: { "src/huge.ts": "too_large" },
    stats: {
      sourceFiles: 7,
      analyzedFiles: 6,
      skippedFiles: 1,
      overLimit: 0,
      internalEdges: 6,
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

test("a connected source file has nothing extra to explain", () => {
  const g = describeFile("src/core.ts", analysis());
  assert.equal(g.kind, "dependencies");
  assert.equal(g.internalImports, 2);
  assert.equal(g.importers, 1);
  assert.equal(g.hasGraph, true);
});

test("an analyzed file with no repository imports is 'no dependencies detected', not 'not analyzed'", () => {
  const g = describeFile("src/lonely.ts", analysis());
  assert.equal(g.kind, "isolated");
  assert.equal(g.title, "No dependencies detected");
  assert.match(g.message, /detected no imports of other repository files/);
  assert.equal(g.hasGraph, false);
  // A partial analysis says an importer could be missing.
  assert.match(describeFile("src/lonely.ts", analysis({ treeTruncated: true })).message, /could be missing/);
});

test("documentation explains why the graph is empty", () => {
  const g = describeFile("AGENTS.md", analysis());
  assert.equal(g.kind, "not_analyzed");
  assert.equal(g.title, "Documentation file");
  assert.match(g.message, /doesn't track imports/);
  assert.match(g.message, /No incoming imports were detected in the analyzed files\./);
  // Never claims that nothing in the whole repository imports the file.
  assert.doesNotMatch(g.message, /in this repository imports|No file in/);
  assert.equal(g.hasGraph, false);
});

test("config, JavaScript and non-code files get their own explanation", () => {
  assert.equal(describeFile("package.json", analysis()).title, "Configuration file");
  assert.match(describeFile("package.json", analysis()).message, /set up tools/);
  const js = describeFile("scripts/build.js", analysis());
  assert.equal(js.title, "JavaScript file");
  assert.match(js.message, /\.ts, \.tsx/);
  // Imported non-TS files still show their importers in the graph.
  const css = describeFile("src/styles.css", analysis());
  assert.equal(css.kind, "not_analyzed");
  assert.equal(css.hasGraph, true);
  assert.match(css.message, /Incoming imports were detected from 1 analyzed file\./);
});

test("skipped and over-limit sources say they weren't analyzed", () => {
  const huge = describeFile("src/huge.ts", analysis());
  assert.equal(huge.title, "Not analyzed: file too large");
  assert.match(huge.message, /256 KB/);
  const later = describeFile("src/later.ts", analysis({ stats: { ...analysis().stats, overLimit: 3 } }));
  assert.equal(later.title, "Not analyzed: analysis limit reached");
  assert.match(later.message, /No incoming imports were detected in the analyzed files, and some files weren't analyzed\./);
});

test("unsupported repositories explain that there's no dependency graph", () => {
  const g = describeFile("README.md", analysis({ status: "unsupported", imports: {}, importedBy: {} }));
  assert.equal(g.kind, "not_analyzed");
  assert.match(g.message, /no TypeScript source files/);
  // With a truncated tree it doesn't claim there are none at all.
  const partial = describeFile("README", analysis({ status: "unsupported", imports: {}, importedBy: {}, treeTruncated: true }));
  assert.match(partial.message, /part of this repository's file tree that GitHub returned/);
  assert.doesNotMatch(partial.message, /has no TypeScript/);
});

test("suggests nearby analyzed files, then the README and most-imported files", () => {
  const files = ["README.md", "AGENTS.md", "package.json", "src/index.ts", "src/core.ts", "src/util.ts", "src/lonely.ts"];
  const s = suggestNextFiles("src/lonely.ts", analysis(), files);
  // Same folder first, most connected first; tests are left out for non-test files.
  assert.deepEqual(
    s.nearby.map((x) => x.path),
    ["src/util.ts", "src/core.ts", "src/index.ts", "src/deep/a.ts"],
  );
  assert.equal(s.nearby[0].reason, "Same folder · imported by 4");
  assert.equal(s.nearby[3].reason, "Imports 1");
  // Starting points skip files already suggested as nearby (src/util.ts).
  assert.deepEqual(s.start, [{ path: "README.md", reason: "The repository's README", kind: "readme" }]);

  // From a root document, the shallowest well-connected sources come first.
  const fromDocs = suggestNextFiles("AGENTS.md", analysis(), files);
  assert.equal(fromDocs.nearby[0].path, "src/util.ts");
  assert.equal(fromDocs.nearby[0].reason, "Imported by 4");
  assert.equal(fromDocs.start[0].path, "README.md");
  // Files without any repository imports aren't suggested while connected ones exist.
  assert.ok(!fromDocs.nearby.some((x) => x.path === "src/lonely.ts"));

  // Test files suggest other test files too.
  assert.ok(suggestNextFiles("test/other.ts", analysis(), files).nearby.some((x) => x.path === "test/helpers.ts"));

  // Without analysis data, only the README is suggested.
  const none = suggestNextFiles("AGENTS.md", analysis({ status: "unsupported", imports: {}, importedBy: {} }), files);
  assert.deepEqual(none, { nearby: [], start: [{ path: "README.md", reason: "The repository's README", kind: "readme" }] });
  // The README itself isn't suggested to itself.
  assert.deepEqual(suggestNextFiles("README.md", analysis({ status: "unsupported", imports: {}, importedBy: {} }), files).start, []);
});

test("where to start: README, verified package.json entries, then connected non-test sources", () => {
  const files = ["README.md", "package.json", "src/index.ts", "src/core.ts", "src/util.ts", "src/lonely.ts", "src/deep/a.ts", "test/helpers.ts", "bin/cli.js"];
  const data = analysis({
    packageEntries: [
      { field: "exports", target: "./dist/index.js" }, // → src/index.ts (build output mapped to source)
      { field: "main", target: "./dist/index.cjs" }, // same file: not repeated
      { field: "types", target: "./dist/missing.d.ts" }, // no such source: never recommended
      { field: "bin", target: "./bin/cli.js" },
    ],
  });
  assert.deepEqual(recommendStartingPoints(data, files), [
    { path: "README.md", reason: "The repository's README", kind: "readme" },
    { path: "src/index.ts", reason: 'Source of "exports" (dist/index.js) in package.json', kind: "entry" },
    { path: "bin/cli.js", reason: 'Listed as "bin" in package.json', kind: "entry" },
    // test/helpers.ts imports util too, but tests are never recommended; util has 4 importers.
    { path: "src/util.ts", reason: "Imported by 4 analyzed files", kind: "hub" },
  ]);
  // Files imported by only one file aren't presented as highly connected.
  assert.ok(!recommendStartingPoints(data, files).some((r) => r.path === "src/core.ts"));
  // Limits and exclusions apply.
  assert.equal(recommendStartingPoints(data, files, { limit: 2 }).length, 2);
  assert.equal(recommendStartingPoints(data, files, { exclude: new Set(["README.md"]) })[0].path, "src/index.ts");
});

test("where to start works for unsupported repositories (README and Node's default entry)", () => {
  const data = analysis({ status: "unsupported", imports: {}, importedBy: {}, packageEntries: [{ field: "main", target: "index.js", implied: true }] });
  assert.deepEqual(recommendStartingPoints(data, ["Readme.md", "index.js", "lib/express.js"]), [
    { path: "Readme.md", reason: "The repository's README", kind: "readme" },
    { path: "index.js", reason: 'Default entry: package.json has no "main", so Node.js loads index.js', kind: "entry" },
  ]);
  // The implied index.js isn't redirected to another file.
  assert.deepEqual(recommendStartingPoints(data, ["index.ts"]), []);
});
