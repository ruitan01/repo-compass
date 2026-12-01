# File search and filters (name/path, TypeScript only, hide tests)

Labels: v2, priority:P1, area:navigation
Estimate: M (4–6 h)

## Why
Finding a known file in a large repository means expanding folders by hand. This is priority 3 in V2_PLAN.md.

## Scope
- A search box above the file tree. Case-insensitive match on file name and full path; with several space-separated terms, all must match (e.g. `hooks use`). Results appear as a filtered tree (rebuilt with `buildFileTree` from the matching entries, all ancestors expanded) with matches highlighted.
- Filter chips: **TypeScript sources** (`isAnalyzableSource`) and **Hide tests** (`isTestPath`). Show how many files are hidden ("Showing 42 of 1,203 files").
- Keyboard: `/` focuses the search (unless already typing in an input), `Esc` clears it, ↓ and Enter move into and select results.
- Selection stays in sync: selecting a result updates the graph and panel. If the selected file is hidden by the current filter, show "Selected file is hidden by filters · Show" rather than silently dropping it. Navigating to a hidden file from the graph or panel clears or overrides the filter, so the tree highlight is never lost.
- Filters persist while navigating within a repository and reset when a new repository is loaded.
- No new dependency (no fuzzy-search library). Use `useDeferredValue` so typing stays responsive on large trees.

## Acceptance criteria
- [ ] Unit tests for the match/filter function (several terms, path match, TypeScript only, hide tests, empty query).
- [ ] Typing stays responsive on a large repository (e.g. `microsoft/vscode`, whose tree is truncated).
- [ ] When nothing matches, "No files match" appears with a clear-filters action.
- [ ] Tree, graph and panel stay in sync across search, filter changes, Back and graph clicks.
- [ ] Works at 390 px (full-width search box, chips wrap).
- [ ] Lint, tests and build pass; deployed and verified.
