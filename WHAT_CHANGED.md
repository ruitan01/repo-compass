# Repo Compass — What changed from v1 to v2

MPCS 51238 (Design, Build, Ship). Date: 2026-12-01.
Live site: https://repo-compass-b65e.vercel.app · v1 release: `85a49d9` (2026-11-17) · v2: `main`.

## Where the evidence comes from

This project has three kinds of evidence, and they are kept separate on purpose:

| Source | Who | What it is | Where |
|---|---|---|---|
| **v1 user testing** | **Real person (human)** | Observations and comments from testing v1 with another user | `V2_PLAN.md` ("User Testing Findings"); tester quotes recorded in the issue specs in `docs/v2-issues/` (#1, #2, #4, #9) |
| **Design review** | AI coding assistant (Claude) | Automated browser checks and code review: contrast, touch targets, focus, states | `docs/DESIGN_REVIEW.md` |
| **Agent-assisted usability walkthrough** | AI coding assistant (Claude), **not a real user** | The v2 test protocol, performed by the assistant in Chrome | `docs/V2_USABILITY_WALKTHROUGH.md` |
| **Final security pass** | AI coding assistant (Claude), fresh session | Independent code and configuration review | `SECURITY_PASS.md` |

**Second round of human testing: still pending.** The protocol is ready (`docs/USER_TESTING_PROTOCOL.md`), but no real person has tested v2 yet. Nothing in this document claims that v2 solves the v1 problems for real users. That still has to be validated, and issue #10 stays open for it.

## The v1 feedback that shaped v2 (human)

From `V2_PLAN.md`: the dependency graph displayed relationships between files, but the tester **had difficulty understanding what those relationships meant** for exploring the repository. A file imported by many others doesn't tell a newcomer why it matters or whether to start reading there. The plan calls this the gap between *visualizing* code structure and *helping users understand* it.

Specific comments from v1 testing, as quoted in the issue specs:

- Scrolling over the graph zoomed it instead of scrolling the page, "which was a little frustrating" (#1).
- The page margins should be wider (#2).
- After selecting a file with no references, such as `AGENTS.md`, the tester wasn't sure where to go next (#4).
- The tester asked whether it could access private repositories with the required permissions (#9).

## What changed, and why

v2 was planned as ten GitHub issues (#1–#10), each built and deployed incrementally. Issue specs: `docs/v2-issues/`.

### Fixes for direct v1 complaints

| Issue | Change | Why (v1 feedback) |
|---|---|---|
| #1 | A plain mouse wheel over the graph now scrolls the page. Zooming takes Ctrl/⌘ + wheel, a pinch, or the +/− buttons, and a short hint explains this. One-finger swipes scroll on touch screens. (`24e8ad3`) | The tester was frustrated that scrolling zoomed the graph. |
| #2 | Wider page margins and a graph height that depends on the viewport. The landing hero collapses once a repository loads. (`2684167`, `38efa92`) | The tester asked for wider margins; the graph filled the screen. |
| #4 | Empty states explain *why* a file has no dependency data (documentation, config, not analyzed, isolated) and suggest next files. Wording is "not detected in the analyzed files" rather than a claim that none exist. (`0a1d8ab`, `17e2d9d`) | The tester didn't know where to go after selecting `AGENTS.md`. |
| #9 | The README explains why only public repositories are supported, and how private support could be built safely (per-user GitHub App sign-in, per-user caches). The not-found message links to it. The server token's scope was **not** widened. (`47127a9`) | The tester asked about private repositories. |

### Helping users understand structure (the main v1 finding)

| Issue | Change | Why |
|---|---|---|
| #3 | A shared, tested classification of every file (source, documentation, config, test, asset…) and its analysis status. (`1cc90a4`) | Groundwork for the empty states, "Where to start" and search. |
| #5 | **"Where to start"**: a short reading list (root README, `package.json` entry points, most-imported sources), where each item comes with a checkable reason such as "Imported by 15 analyzed files". (`3a7c26b`) | Priority 1 in `V2_PLAN.md`: move users from *seeing* dependencies to deciding where to start. |
| #6 | Plain-language explanations of graph concepts (imports, importers, two-way edges, type-only, alias, unresolved), reachable by mouse, keyboard and touch. (`5612985`) | Priority 2: make the existing visualization understandable without prior architecture knowledge. |
| #7 | File search, with filters for TypeScript-only and hiding tests, kept in sync with the graph and panel. (`afdf660`) | Priority 3: find files without expanding folders by hand. |
| #8 | A read-only in-app file preview, pinned to the commit, shown as plain text and size-limited. Files must be in the repository tree. (`fc3e730`) | Priority 3: read code without switching to GitHub, and make documentation files useful destinations. |

### Design review (agent, not user testing) — #10

`docs/DESIGN_REVIEW.md` found and fixed:

- WCAG AA contrast failures in small secondary text and badges;
- touch targets under 24 px;
- a weak focus indicator in the file tree;
- misleading counts for truncated trees (e.g. `torvalds/linux`);
- preview issues: no retry, a stale result shown on reopen, scroll leaking to the page, and "Preview" offered for binary files.

Commits: `0813e17`, `5377336`, `2dbcbde`. The review's numbering was corrected in the final pass: a non-issue had been listed as finding 11 and is now under "Checked and found acceptable".

### Agent-assisted usability walkthrough (agent, not a real user) — #10

`docs/V2_USABILITY_WALKTHROUGH.md`: the assistant ran the human test protocol on production at 1440 px and 390 px.

- **Fixed:** large graphs hid one or both sides on first view, and on phones no neighbor names were visible (`c1f572a`). The fix frames both nearest columns and adds "← 15 importers" / "2 imports →" buttons. A stale file-tree hint was also fixed (`4917321`).
- **Not changed; to watch in human testing:** "README" + Enter opens a nested README before the root one. On phones, file details are far below the graph.

### Final security pass — #10

`SECURITY_PASS.md`, from an independent review in a fresh session:

- public-only visibility is now enforced before every cached result, including the imports route with an explicit commit, which previously skipped it;
- preview cache keys keep file paths case-sensitive;
- not-found answers are cached briefly, GitHub calls pause after a rate-limit response, and concurrent analyses are capped (all per server instance);
- analysis downloads are bounded;
- error logging is sanitized;
- baseline security headers were added and `X-Powered-By` removed;
- Claude Code deny rules now cover `.env` files;
- a dev-only dependency advisory was fixed.

Commits: `c333e92`, `679c44e`, `8c062ac`, `cecbdcc`. 13 regression tests were added (91 tests in total).

## What did not change

- Still public repositories only, the default branch only, and TypeScript-only import analysis (JavaScript is planned).
- No accounts, no database and no AI features, as in v1.
- There is no global rate limit, and caches are per server instance (see `SECURITY_PASS.md` §6).
- Phone layout order and search result ordering are unchanged (see the walkthrough).

## Still to do (issue #10 stays open)

1. **Human testing of v2** with at least two people, using `docs/USER_TESTING_PROTOCOL.md`. Record only what was actually observed or said.
2. A visual check with fresh screenshots, and a touch check on a physical phone.
3. Decide on the remaining walkthrough items (search ordering, phone layout) based on what real users do.
