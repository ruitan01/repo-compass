# Repo Compass v2 — Agent-assisted usability walkthrough

Part of issue #10. Date: 2026-12-01.

> **This is agent-assisted usability testing, not real human user feedback.** The walkthrough was done by an AI coding assistant (Claude) in Chrome, following `docs/USER_TESTING_PROTOCOL.md`. No real users took part in this round, and nothing below is a quote from or observation of a person. The assistant also helped build the app, so it is not a truly new user: it tried to act like one (using only what is on screen, clicking rather than scripting where possible), but its results can't replace human testing.

## Human feedback so far

- **v1 (human):** one person tested v1 (see `V2_PLAN.md`, "User Testing Findings"). The graph showed relationships between files, but the tester had trouble understanding what those relationships meant and where to start reading.
- **How v2 responded:** that finding set the v2 priorities: recommended starting points with reasons ("Where to start", #5), plain-language explanations of graph concepts (#6), and file search (#7) plus an in-app preview (#8) for a smoother workflow.
- **v2 (human): still pending.** A second round of testing with real people, using `docs/USER_TESTING_PROTOCOL.md`, hasn't been done yet. Whether v2 actually closes the v1 gap is not yet validated by users.

## Method

- **Browser:** a new Chrome tab with the site's local and session storage cleared, on production (https://repo-compass-b65e.vercel.app, commit `7c2bcf6`).
- **Widths:** 1440 × 900 (laptop) and 390 × 844 (phone). The browser window couldn't be resized in this environment, so each width was loaded in a same-origin frame of exactly that size; at 1440 the frame was scaled down to fit the screen.
- **Interaction:** real mouse clicks, typing and wheel scrolling on what was visible in screenshots. Touch gestures (pinch, two-finger pan) couldn't be performed; on the phone layout the + / − / Fit buttons were used instead.
- **Repository:** `vercel/swr`, as in the protocol.

## Task results (before the fixes below)

| Task | 1440 px | 390 px |
|---|---|---|
| 1. Find a good starting file and say why | **Completed.** "Where to start" appears both in the empty graph and the side panel, with reasons (e.g. "Imported by 15 analyzed files"). Opened `src/index/index.ts` from it. | **Completed.** The "Where to start" chips are in the graph area on the first or second screen. |
| 2. Find `cache.ts` and read it in the app | **Completed.** Typed in the search box (one match), clicked the file, then "Preview file". | Not repeated in this walkthrough (preview at 390 px was checked in the design review: full screen, readable). |
| 3. How many files import `src/_internal/types.ts`? | **Completed, from the side panel** ("Imported by 15"). In the graph, about 7 of the 15 importers were off-screen or cut off on the left, while the right half of the canvas was mostly empty. | **Completed only via the small "← 15" on the focus node.** No importer or import file names were visible in the first view: both sides were cut off at the edges. "Fit" showed everything at 25%, too small to read. |
| 4. Scroll the page past the graph, then zoom it | **Completed.** Plain scrolling over the graph scrolled the page and showed "Ctrl + scroll to zoom the graph"; the + button zoomed. | **Completed with the + button.** Pinch not tested (simulated input only). |
| 5. Select `README.md` and decide what to do next | **Completed, with one wrong turn.** Searching "README" and pressing Enter opened `examples/api-hooks/README.md` (19 matches; folders are listed before root files). The root README was reached via the "README.md" chip in "Where to go next". Its "Documentation file" card is clear and offers Preview and next files. | Not repeated (the documentation card was checked at 390 px in the design review). |

## Findings

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | **Large graphs hide one or both sides.** The first view centered on the selected file at the 65% minimum zoom. On desktop, a side with two columns (15 importers) was half off-screen while the other side had room to spare. On a phone, no neighbor names were visible at all, and Fit (25%) was unreadable. | High (core task: understanding incoming and outgoing dependencies) | **Fixed** (`c1f572a`). If the whole graph doesn't fit at a readable zoom, the first view now frames the selected file and the nearest column on each side (desktop: both fully visible at 69% for `types.ts`). Any side still partly off-screen gets a labeled button, "← 15 importers" / "2 imports →", that pans to its next hidden column without changing the zoom. On phones these buttons make both directions discoverable. Pan, zoom, Fit and the 65% minimum are unchanged. Covered by new tests. |
| 2 | **Misleading tree hint.** Below 1280 px the file tree header said "Select a file to see its imports" even when a file was selected. | Low | **Fixed** (`4917321`): shown only until a file is selected, then the header reads "Files". |
| 3 | **Search + Enter picks a nested file before the root one.** "README" + Enter opens `examples/api-hooks/README.md`, not the repository's README. | Medium | **Not changed** (changing result order is beyond a small fix during the freeze). The root README is first in "Where to start". Worth watching in human testing. |
| 4 | **Phone: details are far down the page.** Selecting a file in the tree updates the graph, but the side panel (Imports / Imported by lists, Preview file) is about 1,450 px further down. | Medium | **Not changed** (layout change). Already listed in `DESIGN_REVIEW.md`. |
| 5 | **Similar names in "Where to start".** Two `index.ts` entries differ only by folder (`src/index`, `src/infinite`), and package.json reasons are cut off with "…" in the side panel at 1440 px. | Low | Not changed. The folder is shown under each name. |
| 6 | **"Nearby" files for a nested README** come from other example folders (e.g. `examples/suspense-global` for `examples/api-hooks/README.md`). | Low | Not changed; noted. |

Not an app issue: one keyboard "Return" press sent by the browser automation tool didn't reach the search box; pressing Enter again worked, and `Enter` opening the first match was confirmed.

## Verification of the fixes

- **Desktop:** `vercel/swr` → `src/_internal/types.ts`. Both nearest columns are visible on load. "← 15 importers" pans to the second column (all 15 visible), and "2 imports →" then appears. A small graph (`src/index/index.ts`) still fits whole, with no buttons.
- **Phone:** the same file shows the focus node at 65% with both buttons. "2 imports →" shows both imports, "← 15 importers" shows the importer columns, and the tree header reads "Files".
- **Checks:** 78 tests, type check, lint and production build all pass. Verified locally (`next dev`) before deployment, then on production.

## Still to do

- **Human testing (second round):** at least two people, using `docs/USER_TESTING_PROTOCOL.md`. Findings 3 and 4 are the main things to watch, along with whether the new side buttons are noticed.
- A touch check on a physical phone (pinch, two-finger pan, side buttons).
- ~~The independent security review, in a fresh session~~: done; see [`SECURITY_PASS.md`](../SECURITY_PASS.md).
