# Repo Compass v2 — Design review

Part of issue #10 (v2 release). Review date: 2026-12-01. Version reviewed: `main` after the Stage 5 preview (`fc3e730`) and the private-repository documentation (#9), running locally (`next dev`) and on https://repo-compass-b65e.vercel.app.

> **This is not user testing.** Everything below comes from automated browser checks and code review, done by an AI coding assistant (Claude) in Chrome. No real users took part, and no user feedback is quoted or implied. Real usability testing is still to be done as part of #10.

## Method

- **Viewports:** 390 × 844 (phone) and 1440 × 900 (laptop). The browser window itself couldn't be resized in this environment, so each width was loaded in a same-origin `<iframe>` of exactly that size.
- **States exercised,** with real public repositories (`vercel/swr`, `pmndrs/zustand`, `ruitan01/repo-compass`, `microsoft/vscode`, `torvalds/linux`):
  - landing page;
  - loading (tree request artificially delayed); invalid URL; repository not found; rate limit (simulated with a stubbed 429 response, to avoid using up the real API quota);
  - overview and Where to start;
  - search, filters and the hidden-selection notice;
  - connected and isolated graph files; documentation and binary-asset empty states;
  - the graph help popover and panel explanations;
  - file preview: content, error (stubbed 502), retry, binary, too large, long lines, phone layout;
  - a truncated tree (`torvalds/linux`).
- **Contrast audit:** a script checked every visible text element against WCAG 2.2 AA (4.5:1 for normal text, 3:1 for large text). It converted Tailwind's `lab()` colors to sRGB and blended translucent backgrounds layer by layer up to the page background. Disabled controls are exempt and were ignored.
- **Target-size audit:** every button, link and input smaller than 24 × 24 px (WCAG 2.2 SC 2.5.8, minimum target size).
- **Focus:** a search of the code for focus styles that remove the outline without a visible replacement.
- **Screenshots:** used earlier in v2 (stages 1–5). During this session the browser extension's screenshot capture stopped working (it timed out on every page), so this review relied on measured layout boxes, computed styles and the DOM rather than new screenshots. A person should re-check the visuals (see "Still to check").

## Findings and fixes

| # | Area | Finding | Severity | Status |
|---|------|---------|----------|--------|
| 1 | Contrast | Small secondary text (file sizes, folder paths, commit SHA, line numbers, config labels, input placeholders) used `slate-400`, measuring **2.35–2.63:1** on white and slate-50. | High (WCAG AA failure, affects most screens) | **Fixed** (`0813e17`): `slate-500` (≥ 4.5:1); `indigo-700` for sizes on selected tree rows (which measured 4.26:1 with `slate-500`). |
| 2 | Contrast | `type` / `re-export` badges: `slate-500` on `slate-100`, **4.35:1**. Folder path on the selected graph node: `indigo-200` on `indigo-600`, **4.32:1**. | Medium | **Fixed** (`0813e17`): `slate-600`, `indigo-100`. |
| 3 | Contrast (non-text) | The "?" explanation and search-clear icon buttons were `slate-400`, below 3:1 for interface components. | Medium | **Fixed** (`0813e17`): `slate-500`. |
| 4 | Touch targets | Several controls were under 24px tall: explanation buttons 20 × 20, search clear 20 × 20, panel Back 20px, Preview file 21px, GitHub link 16px, line links (`L12`) 17px, example chips 23px. | Medium (phones) | **Fixed** (`0813e17`): 24px minimum. The inline "Why?" link on the landing page is 15px tall, but it sits in a sentence, which the criterion exempts. |
| 5 | Keyboard focus | File-tree rows only changed to a slate-100 background on keyboard focus (about 1.1:1 against white), easy to miss. | Medium | **Fixed** (`0813e17`): indigo inset focus ring, like the rest of the app. |
| 6 | Truncated trees | For `torvalds/linux`, where GitHub returns only part of the tree, the header said "67,355 files · 4,119 folders" and the search counter "of 67,355 files", as if complete. The analysis said "This repository has no TypeScript source files", which can't be known from a partial tree. | Medium (inaccurate) | **Fixed** (`5377336`): "67,355+ files · 4,119+ folders (partial)", "of 67,355 loaded files", "No TypeScript source files were found in the part of the file tree GitHub returned". A test covers the file-level wording. The existing amber banner was already accurate. |
| 7 | Preview | The error state only offered "Open on GitHub", with no retry. | Low | **Fixed** (`2dbcbde`): "Try again". |
| 8 | Preview | Reopening a file briefly showed the previous result (including an earlier error) before reloading. | Low | **Fixed** (`2dbcbde`): each opening is a new request and starts with "Loading file…". |
| 9 | Preview | Scrolling to the end of the code could carry on scrolling the page behind the dialog. | Low | **Fixed** (`2dbcbde`): `overscroll-contain`. |
| 10 | Preview | "Preview file" was offered for binary assets (e.g. `favicon.ico`) where it could only say "can't be shown as text". | Low | **Fixed** (`2dbcbde`): hidden for known binary formats; the server still rejects them. |
| 11 | Graph (found in the agent-assisted walkthrough) | Large graphs hid one or both sides on first view; on phones no neighbor names were visible. | High | **Fixed** (`c1f572a`); see `docs/V2_USABILITY_WALKTHROUGH.md`. |
| 12 | File tree (walkthrough) | "Select a file to see its imports" stayed visible after a file was selected (below 1280 px). | Low | **Fixed** (`4917321`). |

> **Correction (2026-12-01, final security pass):** an earlier version of this table listed a non-issue as finding 11 (an invalid URL submitted during a load "seemed to be replaced"). It was not a bug, and the same behavior is already covered under "Loading / errors" below, so it was moved there and the last two rows were renumbered (old 12 → 11, old 13 → 12). There are 12 findings; 12 are fixed.

### Checked and found acceptable

- **Landing:** the form is above the fold at both widths. No horizontal scroll at 390px. The "Public GitHub repositories only. Why?" note (#9) is quiet and readable.
- **Loading / errors:** the loading state names the repository, and the button changes to "Exploring…" and is disabled. (An invalid URL submitted during a load looked at first as if it was replaced by the earlier load; in fact the disabled button and examples meant the second submission never happened.) Invalid URL, not found (with the "Why only public repositories?" link) and rate limit (with the reset time) messages are specific, and each offers a retry where it makes sense.
- **Workspace at 1440px:** after loading, the compact header puts the workspace about 240px from the top. Tree, graph and panel columns line up (≈585px). "Where to start" lists 5 items with reasons.
- **Empty states:** documentation and binary files explain why the graph is empty, using the "detected in the analyzed files" wording. The graph card's text doesn't overflow at either width.
- **File preview:** full screen at 390px (32px close button, 24px toolbar buttons); a centered 1152 × 832 panel at 1440px. Long lines scroll inside the code area only. Escape and the close button work, and focus returns to the opener. Raw HTML in files stays literal text.

## Remaining limitations (not changed in this review)

- **Phone layout order:** below 1024px the workspace stacks graph → tree → panel. At 390px "Where to start" and the file details start about 1,670px down, two to three screens below the graph, so selecting a file in the tree shows its details far below. Fixing this properly (e.g. tabs, or moving the panel) is a layout change, not a small fix. It's worth watching in user testing.
- **Small graph text:** node labels are 10–11px at 100% zoom, and the initial fit can be 65%. On phones that's small, though readable after zooming in (pinch or +).
- **Preview long lines** don't wrap; they scroll horizontally. A wrap toggle would help on phones.
- **Rate limit** was tested with a stubbed response, not by exhausting the real GitHub quota.
- **Touch** behavior (two-finger graph pan and pinch) was verified with simulated events in earlier stages, not on a physical phone.
- **No dark mode.** v1 is light-only, and that's unchanged.

## Still to check (by a person, as part of #10)

- A visual pass with fresh screenshots at 390px and 1440px, since screenshot capture failed in this session.
- Real usability testing with at least two people, using the tasks in `docs/v2-issues/10-final-review.md`.
- ~~The final, independent security review~~: done in a fresh session; see [`SECURITY_PASS.md`](../SECURITY_PASS.md).
