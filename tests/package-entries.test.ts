import { test } from "node:test";
import assert from "node:assert/strict";
import { readPackageEntries, resolvePackageEntry } from "../src/lib/analysis/package-entries.ts";

test("reads entry fields in recommendation order, exports first", () => {
  const entries = readPackageEntries(
    JSON.stringify({
      main: "./dist/index.cjs",
      module: "./dist/index.js",
      types: "./dist/index.d.ts",
      bin: { tool: "./bin/tool.js" },
      exports: {
        "./package.json": "./package.json",
        ".": { types: "./dist/index.d.ts", import: "./dist/index.js", require: "./dist/index.cjs" },
        "./utils/*": "./dist/utils/*.js",
      },
    }),
  );
  assert.deepEqual(entries, [
    { field: "exports", target: "./dist/index.js" },
    { field: "exports", target: "./dist/index.cjs" },
    { field: "bin", target: "./bin/tool.js" },
    { field: "types", target: "./dist/index.d.ts" },
  ]);
});

test("string exports, implied index.js and invalid JSON", () => {
  assert.deepEqual(readPackageEntries('{"exports":"./src/main.ts"}'), [{ field: "exports", target: "./src/main.ts" }]);
  assert.deepEqual(readPackageEntries('{"name":"x"}'), [{ field: "main", target: "index.js", implied: true }]);
  assert.deepEqual(readPackageEntries("not json"), []);
  assert.deepEqual(readPackageEntries("[]"), []);
});

test("resolves entries to files that exist, preferring TypeScript sources", () => {
  const files = new Set(["src/index.ts", "src/cli/index.tsx", "lib/plain.js", "index.js", "dist/only-built.js"]);
  const r = (target: string, field = "main") => resolvePackageEntry({ field, target }, files);
  assert.equal(r("./dist/index.js")?.path, "src/index.ts");
  assert.equal(r("./dist/index.js")?.fromBuild, true);
  assert.equal(r("./dist/index.d.ts", "types")?.path, "src/index.ts");
  assert.equal(r("./dist/cli")?.path, "src/cli/index.tsx");
  assert.equal(r("./src/index")?.path, "src/index.ts");
  assert.equal(r("./src/index.js")?.path, "src/index.ts"); // .js specifier for a .ts file
  assert.equal(r("lib/plain.js")?.path, "lib/plain.js");
  assert.equal(r("dist/only-built.js")?.path, "dist/only-built.js");
  // Other build/source folder names (e.g. ky: distribution/ → source/).
  const ky = new Set(["source/index.ts"]);
  assert.equal(resolvePackageEntry({ field: "exports", target: "./distribution/index.js" }, ky)?.path, "source/index.ts");
  // Nonexistent, outside the repository or wildcard targets are never recommended.
  assert.equal(r("./dist/missing.js"), null);
  assert.equal(r("../other/index.js"), null);
  assert.equal(r("./dist/*.js"), null);
});
