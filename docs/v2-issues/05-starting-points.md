# Guided exploration: recommended starting points with explained reasons

Labels: v2, priority:P2, area:guidance
Estimate: M–L (6–8 h)

## Why
From the user testing in V2_PLAN.md: knowing that a file has many importers doesn't tell a newcomer where to start. v1's "Most imported files" list (in the panel overview and the graph placeholder) is a start, but it doesn't explain anything and ignores docs and entry points.

## Scope
A pure, unit-tested function, e.g. `recommendStartingPoints(entries, analysis, packageJson?)` in `src/lib/guide/`, returning about 5–8 items shaped `{ path, reasons: string[], group }`. Every reason is a fact the user can check:

- **Read first:** root `README*`, `CONTRIBUTING*`, a `docs/` index. Reason: "Repository README".
- **Entry points:** files named in the root `package.json` `main` / `module` / `exports` / `bin` (a `dist/*.js` target maps back to `src/*.ts` only when that source file exists), and conventional names at a source root (`src/index.ts`, `src/main.ts`, `app/layout.tsx`, `app/page.tsx`, `pages/_app.tsx`). Reasons: "Listed as `main` in package.json", "Named index.ts at the src/ root".
- **Core modules:** the most-imported analyzed files, leaving out tests, and type-only hubs if they would crowd out everything else. Reason: "Imported by 23 files".
- **Wide-reaching files:** analyzed files that import many repository files and aren't imported themselves (often where things are wired together). Reason: "Imports 14 repository files; nothing imports it".
- A suggested reading order: docs, then entry points, then core modules.

UI:
- One shared component replaces "Most imported files" in the panel overview and the suggestions in the graph placeholder. It's shown when no file is selected and is also linked from the empty states.
- Each item shows the file and its reasons. Clicking it selects the file, and the tree, graph and panel stay in sync.
- The root `package.json`, if present, is read through the existing raw.githubusercontent.com path (no REST rate-limit cost) as part of the analysis response, with a small size cap.

## Non-goals
- No LLM, no generated summaries, and no labels like "this is the router" unless a fact supports them (file name, package.json field, graph counts).

## Acceptance criteria
- [ ] Unit tests with fixture trees: a library (package.json `main`), a Next.js app (`app/page.tsx`), a repo without package.json, and a repo with no TypeScript (docs only).
- [ ] Every recommendation shows at least one reason, and each reason can be checked in the UI (counts match the panel).
- [ ] Recommendations for `vercel/swr`, `pmndrs/zustand` and `sindresorhus/ky` reviewed by hand, with screenshots in the PR.
- [ ] A shorter list still appears while analysis is loading, failed or unsupported (docs and conventional names still work).
- [ ] Lint, tests and build pass; deployed and verified.

## Depends on
File classification. Works best after the empty states issue.
