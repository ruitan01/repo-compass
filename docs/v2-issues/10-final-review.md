# v2 release: design review, responsive and usability testing, security review, docs, deployment

Labels: v2, priority:P0, area:release
Estimate: M (4–6 h, plus testing sessions)

## Scope
- **Design review:** spacing, type scale and colors consistent with v1; empty states, recommendations, search and preview feel like one product.
- **Responsive:** 390 × 844 and 1440 × 900, plus a check at 768 and 1920. Screenshots saved to `docs/v2-screenshots/`.
- **Accessibility pass:** keyboard-only walkthrough (search → select → graph → preview → Back), visible focus, screen-reader labels, `prefers-reduced-motion`.
- **Security review:** the new `/api/repo/file` route (input validation, size limits, no HTML injection); no secrets in client bundles (`server-only` still guards GitHub access); `GITHUB_TOKEN` scope unchanged; `npm audit`.
- **Usability testing with real users (at least 2–3 people, including the v1 tester if possible)**, using tasks from V2_PLAN.md:
  1. Find a good file to start reading and explain why you picked it.
  2. Select `AGENTS.md` (or a README) and say what you'd do next.
  3. Find a specific file by name and read its contents without leaving the app.
  4. Scroll the page past the graph, then zoom the graph.
  Record findings, quotes and fixes in `V2_PLAN.md` (or a new `V2_RESULTS.md`).
- **Docs:** README feature list, API (new endpoint), limitations, screenshots; V2_PLAN.md updated with what shipped and what was deferred.
- **Deployment verification** on Vercel, using the README checklist plus the new features.

## Acceptance criteria
- [ ] All v2 issues closed, or deferred with a note.
- [ ] Testing notes from at least 2 real users committed.
- [ ] Security checklist completed in the PR description.
- [ ] Live site verified at both widths; README updated.
