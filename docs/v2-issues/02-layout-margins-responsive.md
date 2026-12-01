# Layout: wider page margins, viewport-aware graph height, responsive review

Labels: v2, priority:P0, area:layout, user-feedback
Estimate: S–M (3–4 h)

## Why
Tester feedback: *"it would be worth widening the margins on the page"*. There's almost no room beside the graph to scroll from. The workspace is `max-w-7xl` with `px-6`, and the graph has a fixed `h-[36rem]`, which fills most of a laptop screen.

## Scope
- Review the page gutters (`page.tsx`, `RepoExplorer.tsx`) and the workspace grid (`RepoWorkspace.tsx`). Keep at least a 16 px gutter on phones and visible space around the workspace on wide screens.
- Make the graph height depend on the viewport (e.g. `clamp(22rem, 60vh, 36rem)`) so content above and below stays reachable.
- Check the three-column (xl), two-column (lg) and stacked (<lg) layouts: column widths, panel max-heights, sticky headers.
- No horizontal page scroll at any width ≥ 320 px.
- Keep the v1 visual identity: slate palette, rounded-2xl card, Geist fonts, indigo/emerald/amber edge colors.

## Acceptance criteria
- [ ] Before/after screenshots at 390 × 844, 768 × 1024, 1440 × 900 and 1920 × 1080 attached to the PR.
- [ ] At 1440 px, after loading a repo, the first screen shows page content above or below the graph.
- [ ] At 390 px: no horizontal scroll; tree, graph and panel are all reachable; tap targets are at least 32 px.
- [ ] No regressions in v1 features (load repo, select file, graph navigation, Back).
- [ ] Lint and build pass; deployed and verified.

## Depends on
The graph wheel issue (ship it first; it's the main fix for the scrolling complaint).
