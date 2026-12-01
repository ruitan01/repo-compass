# Foundation: classify every file (analyzed, skipped, documentation, config, test, other)

Labels: v2, priority:P0, area:analysis, foundation
Estimate: S (2–3 h)

## Why
Empty states, search filters and recommendations all need the same answer to "what kind of file is this, and what do we know about it?". v1 spreads this logic across `notAnalyzedReason()` in `ImportPanel.tsx` and `isAnalyzableSource()` / `LOW_PRIORITY_RE` in `sources.ts`. One shared module avoids three slightly different versions.

## Scope
A pure, client-safe module (e.g. `src/lib/analysis/file-kind.ts`) with unit tests:

- `fileCategory(path)` returns `"source" | "documentation" | "config" | "test" | "style" | "data" | "asset" | "other"`, based only on the path, extension and well-known names (`README*`, `*.md`, `AGENTS.md`, `LICENSE`, `package.json`, `tsconfig*.json`, `*.config.*`, `.github/**`, test patterns, images, …).
- `analysisStatus(path, analysis)` returns one of:
  - `analyzed` (present in `imports`)
  - `skipped`, with reason `too_large` or `fetch_failed`
  - `over_limit` (an analyzable source left out because of the limits)
  - `not_analyzable` (not a TypeScript source; it can still have importers, e.g. `.css`, `.json`)
  - `pending`, `failed` or `unsupported_repo` (from the analysis state)
- Export `isTestPath()` from `sources.ts` (reusing parts of `LOW_PRIORITY_RE`) for the search filter.
- No guessing at file roles (nothing like "this is the controller"): categories come from names and extensions only.

## Acceptance criteria
- [ ] Unit tests cover every category and status, including `AGENTS.md`, `README.md`, `docs/x.mdx`, `src/index.ts`, `foo.test.tsx`, `styles.css`, `tsconfig.base.json`, `.github/workflows/ci.yml`, `x.d.ts`, and files under `node_modules/` and `dist/`.
- [ ] `ImportPanel`'s `notAnalyzedReason` uses the new module, with the same messages as v1 and no visual change yet.
- [ ] `npm test`, lint and build pass.
