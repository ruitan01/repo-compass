# Intelligent empty states with actionable next steps (no dead ends)

Labels: v2, priority:P0, area:ux, user-feedback
Estimate: M (4–6 h)

## Why
Tester feedback: *"when I select a file like AGENTS.md, there are no references to it, I wasn't sure where to go from there … maybe there could be some information show to a user to confirm the absence of imports."*

In v1, selecting `AGENTS.md` shows a single node in the graph, plus "Imports are only extracted from TypeScript source files" and "No TypeScript file in this repository imports this file." in the panel. That's accurate, but it looks like a failure and doesn't offer a next step.

## Scope
Use the file classification module to give each state its own message in **both** the graph area and the side panel:

| State | What the user sees | Next steps offered |
|---|---|---|
| Analysis loading | Spinner + "Analyzing N TypeScript files…" | — |
| Analysis failed | Error and reason | Retry (existing) |
| Repo has no TypeScript sources | "Dependency analysis covers TypeScript only" | Browse the tree, preview files, open on GitHub |
| Documentation, config or other non-TS file | A clear confirmation, e.g. "This is a documentation file. Repo Compass doesn't track imports for it, and no TypeScript file imports it." If it does have importers (e.g. `.css`, `.json`), list them | Preview the file (once the preview issue lands), open on GitHub, recommended starting points, analyzed files in the same folder |
| Analyzed TS file with no internal imports or importers | "Analyzed: no other file in this repository imports it, and it doesn't import any repository files." Plus a factual note that entry points (pages, scripts, tests, config) often aren't imported by anything | Files in the same folder, starting points |
| Analyzed, with imports but no importers (or the reverse) | Existing lists, plus a one-line explanation of the empty side | — |
| Skipped (too large, download failed, over the limit) | The reason, and that importers may be incomplete | Open on GitHub |
| Partial analysis (over the limit or truncated tree) | Persistent note (existing), worded consistently | — |

- For non-analyzable files with no importers, show a compact file card with the next-step actions instead of a single graph node, so the graph area is never empty.
- All copy is factual and derived from the data. Nothing is inferred about what a file "does".

## Acceptance criteria
- [ ] Selecting `AGENTS.md`, `README.md`, `package.json`, a `.css` file imported by a component, an orphan `.ts` file and a too-large file each shows a distinct, accurate message and at least one clickable next step. Checked on `vercel/swr` and on this repository.
- [ ] No state shows only a single node with no action.
- [ ] Loading, error, unsupported-repo and partial-analysis states look distinct and are announced politely to screen readers.
- [ ] Graph and panel messages never contradict each other.
- [ ] Works at 390 px and 1440 px.
- [ ] Lint, tests and build pass; deployed and verified.

## Depends on
File classification (foundation). The "Preview file" action is added when the preview issue lands.
