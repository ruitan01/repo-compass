# Graph: plain wheel scrolls the page; zoom only with Ctrl/⌘ + wheel, pinch, or controls

Labels: v2, priority:P0, area:graph, user-feedback
Estimate: S (2–3 h)

## Why
Tester feedback: *"if you try to scroll while the mouse is on the graph, you end up zooming, which was a little frustrating."*

Cause in v1: `usePanZoom` in `src/components/DependencyGraph.tsx` zooms on a plain wheel once the canvas has focus, and `navigateFromGraph` focuses the canvas after every node click. After one click, scrolling over the 36rem-tall graph takes over page scrolling. The canvas also has `touch-none`, which blocks one-finger page scrolling over the graph on phones.

## Scope
- Plain wheel over the graph is never intercepted (no `preventDefault`), whether or not the graph has focus.
- Ctrl/⌘ + wheel and trackpad pinch (reported as `ctrlKey`) still zoom around the cursor.
- On plain wheel over the graph, show a brief, non-blocking hint: "Use Ctrl + scroll (⌘ + scroll on Mac) to zoom", like embedded maps do. Throttled, and announced politely at most once.
- Touch: a one-finger vertical swipe scrolls the page (`touch-action: pan-y` or equivalent), two-finger pinch zooms, and mouse/pen drag still pans. Document the chosen touch behavior.
- Toolbar −/+/Fit and keyboard shortcuts (+, −, 0, arrows) stay as they are.
- Update the toolbar hint and the README "Zoom and pan" section.

## Acceptance criteria
- [ ] With the mouse over the graph, plain wheel scrolls the page, both before and after clicking a node.
- [ ] Ctrl + wheel (Windows/Linux) and ⌘ + wheel / pinch (macOS trackpad) zoom the graph without scrolling the page.
- [ ] The zoom hint appears on plain wheel, disappears within about 1.5 s, and never blocks clicks.
- [ ] At 390 px on a touch device (or DevTools touch emulation), swiping over the graph scrolls the page.
- [ ] Drag to pan, click a node to navigate, and "a drag doesn't trigger a click" all still work.
- [ ] Viewport math stays in `focus-graph.ts`; existing tests pass; `npm run lint` and `npm run build` pass.
- [ ] Deployed to Vercel and verified on the live site.

## Out of scope
Layout and margin changes (separate issue).
