# In-app source and documentation preview

Labels: v2, priority:P2, area:preview, security
Estimate: L (6–10 h)

## Why
Users have to switch to GitHub to read a file. With a preview, documentation files like `AGENTS.md` become useful destinations instead of dead ends. This is priority 3 in V2_PLAN.md.

## Scope
**API:** `GET /api/repo/file?repo=<owner/name>&commit=<sha>&path=<path>`. Read the Next 16 route handler docs in `node_modules/next/dist/docs/` first, as AGENTS.md requires.
- Validation: `repo` goes through `parseRepoInput`, `commit` must be 40 hex characters, and `path` must be a file in the cached tree for that commit (no arbitrary URLs, no `..` tricks).
- Fetch with the existing `getFileText()` (raw.githubusercontent.com, so no REST rate-limit cost). Cap the size (e.g. 512 KB; larger files return `too_large` with a GitHub link) and detect binary files (extension allow-list plus a NUL-byte check).
- Respond with JSON `{ text, size, truncated }`, cache it in the LRU by `repo@commit:path`, and send `Cache-Control: public, max-age=…, immutable`, since the content is tied to a commit.

**UI:**
- A "Code" tab next to "Graph" in the center column (the widest area, which matters at 390 px). The dependency panel and its GitHub links stay as they are.
- A plain `<pre>` with line numbers, rendered as text (never `dangerouslySetInnerHTML`). Lines with analyzed imports are marked and can be clicked to go to the imported file. Markdown is shown as source text in v2; rendered Markdown is a later improvement and would need sanitizing.
- The panel's line links (`L12`) can jump to that line in the preview, with "Open on GitHub" kept.
- States: loading, too large, binary, fetch failed, retry.
- Syntax highlighting is optional and only worth adding if the bundle cost is small. It isn't required for this issue.

## Acceptance criteria
- [ ] Previewing `AGENTS.md`, `README.md`, a `.ts` file and a `.json` file works on the live site.
- [ ] A path that isn't in the tree, an invalid commit or an invalid repo returns 400/404 in the standard error shape; unit tests cover the validation.
- [ ] Binary and oversized files show a clear message and a GitHub link.
- [ ] File content is never interpreted as HTML (test with a file containing `<script>`).
- [ ] Changing the selection from the tree, graph or panel updates the preview, and Back works.
- [ ] Works at 390 px (horizontal scroll inside the code block only) and 1440 px.
- [ ] Lint, tests and build pass; deployed and verified.
