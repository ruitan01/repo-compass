# Repo Compass

A visual codebase onboarding tool that helps students and junior developers understand unfamiliar GitHub repositories. Built for MPCS 51238 (Design, Build, Ship).

> **Status: v2** (second round of human testing still pending; issue #10). Accounts, saved repositories and AI features are not part of the project.

**Live site:** https://repo-compass-b65e.vercel.app

## Project documents

- [What changed from v1 to v2](WHAT_CHANGED.md): the changes and the feedback behind them (human v1 feedback kept separate from agent-assisted testing).
- [Final security pass](SECURITY_PASS.md): independent review, findings, fixes, verification and remaining risks.
- [v2 plan](V2_PLAN.md), based on v1 user testing.
- [Design review](docs/DESIGN_REVIEW.md) and [agent-assisted usability walkthrough](docs/V2_USABILITY_WALKTHROUGH.md) (AI assistant, not real users).
- [User testing protocol](docs/USER_TESTING_PROTOCOL.md) for the pending human tests.
- [v2 issue specs](docs/v2-issues/).

## Features

- **Any public repository:** paste a GitHub URL (`https://github.com/owner/repo`, `owner/repo`, SSH or `.git` URLs) or pick an example.
- **File tree** of the default branch, pinned to the exact commit, with file sizes and expand/collapse all.
- **Import analysis** of TypeScript files (`.ts`, `.tsx`, `.mts`, `.cts`): for every file, what it imports (with line links to GitHub), what imports it, unresolved imports and npm packages. Relative imports and tsconfig path aliases (`@/*`, `baseUrl`, `extends`, monorepo configs) are resolved.
- **Interactive dependency graph** centered on the selected file: importers on the left, imports on the right, with type-only and two-way (cycle) dependencies marked. Click a node to move through the codebase; pan by dragging, zoom with Ctrl/⌘ + scroll, pinch or the toolbar. Scrolling over the graph scrolls the page.
- **One shared selection** across the tree, graph and side panel, with Back history.
- **In-app file preview:** "Preview file" in the side panel, the empty-graph card and the status card opens a read-only view of the file (README, `AGENTS.md`, TypeScript, JavaScript, JSON, config, …) with line numbers, the full path, Copy and "Open on GitHub". It closes with Escape, keeps keyboard focus inside while open and returns focus afterwards. On phones it's full screen. Content is always shown as escaped plain text; Markdown and HTML are never rendered. Images and other binary files, and files over 256 KiB, get a clear message and a GitHub link. The file is downloaded only when the preview opens.
- **File search and filters:** a search box above the tree (press `/` to focus, `Enter` opens the first match, `Esc` clears) matches file names and full paths, ignoring case. Every space-separated term must match. Folders with matches open automatically, and the matched text is highlighted. The **TypeScript only** and **Hide tests** filters reuse the analysis rules. A counter shows how many files match, with one click to clear. If the selected file is hidden by the search or filters, a notice says so and offers **Show it**. Search only narrows the tree; the analysis, graph and panel always cover the whole repository. Everything runs in the browser on the loaded tree (`src/lib/file-filter.ts`) and resets when you load another repository.
- Clear loading, empty, error, rate-limit and "unsupported repository" states.
- **Where to start:** a short reading list on the overview and in the empty graph: the root README, `package.json` entry points (`exports`, `main`, `bin`, …), and the TypeScript sources imported by the most analyzed files (tests excluded). Entry points are checked against the actual files, and build output such as `dist/index.js` is mapped back to its source (`src/index.ts`). If no matching file exists, the entry is skipped. Each item shows the reason it's listed. The root `package.json` is the only extra download (from raw.githubusercontent.com, so it doesn't count against the API rate limit).
- **Built-in explanations:** small ⓘ buttons next to Imports, Imported by, Packages, Unresolved, Path aliases and the analysis overview, plus a "How to read this graph" popover in the legend. They explain imports, importers, cycles, type-only imports and aliases in plain language, along with what static analysis can't see. They open on click, tap or the keyboard (Escape or a click outside closes the popover), never on hover alone.
- **No dead ends:** selecting a file without dependencies explains why. It tells apart documentation, config and other non-TypeScript files, analyzed files with no repository imports ("No dependencies detected"), and files that weren't analyzed (too large, download failed, over the file limit). It also suggests nearby connected TypeScript files, the README and the most-imported files to open next. Wording and suggestions come from the analysis data and file names only (`src/lib/analysis/file-kind.ts`, `file-guidance.ts`).

The original project proposal page is kept at [`index.html`](./index.html).

## Stack

- [Next.js 16](https://nextjs.org) (App Router, Cache Components enabled) + TypeScript
- Tailwind CSS v4
- GitHub REST API + raw.githubusercontent.com (called server-side only)
- TypeScript compiler API for static import parsing (server-side only)

## Getting started

Requirements: Node.js 20.9+ (developed on Node 24; `npm test` uses Node's built-in TypeScript support, which needs Node 22.18+) and npm.

```bash
npm install
npm run dev
```

Open http://localhost:3000 and enter a repository, e.g. `https://github.com/vercel/swr` or `vercel/swr`.

### Optional: GitHub token

Without a token, GitHub allows **60 API requests per hour per IP**. A new repository lookup uses 3 (metadata, branch head, tree); repeat lookups within a few minutes are served from cache. File contents for import analysis come from raw.githubusercontent.com, which doesn't count against this limit. To raise the limit to 5,000/hour, create a `.env.local` file:

```bash
GITHUB_TOKEN=github_pat_xxx   # fine-grained token, no scopes needed for public repos
```

`.env*` files are git-ignored. The token is only read on the server and is never sent to the browser.

## Scripts

| Command         | What it does                                  |
| --------------- | --------------------------------------------- |
| `npm run dev`   | Start the dev server                          |
| `npm run build` | Production build (also type-checks)           |
| `npm start`     | Serve the production build                    |
| `npm run lint`  | ESLint                                        |
| `npm test`      | Unit tests (Node's built-in test runner)      |

## How it works

```
Browser (RepoExplorer)  ──GET /api/repo/tree?repo=…──▶  Route handler  ──▶  src/lib/github  ──▶  api.github.com
```

1. The client parses the input for instant validation, then calls `/api/repo/tree`.
2. The route handler validates the input again and calls `getRepoTree()`.
3. `getRepoTree()` makes two GitHub API calls: repository metadata (for the default branch) and the recursive git tree for that branch.
4. The client turns the flat path list into a nested tree (`buildFileTree`) and renders it.

### Import analysis

After the tree loads, the client requests `/api/repo/imports` for the same commit. The server:

1. Picks TypeScript sources (`.ts`, `.tsx`, `.mts`, `.cts`; not `.d.ts`; not under `node_modules`, `dist`, `build`, `.next`, `coverage`).
2. Applies limits before downloading anything: **800 files**, **256 KB per file**, **12 MB total**. Root `src/`, `source/`, `lib/`, `app/` are analyzed first, and tests, examples, docs and scripts last.
3. Downloads files at the pinned commit (16 at a time) and parses each with `ts.createSourceFile`. It records `import … from`, side-effect `import "x"`, `export … from`, and `import x = require()`, and tracks whether each one is type-only.
4. Resolves each specifier against the repository's file list (see below).
5. Builds both directions of the index (`imports` and `importedBy`).

### Module resolution

Every specifier is classified as `relative`, `alias` or `package`:

1. **Relative** (`./`, `../`): resolved against the importing file, unchanged from Stage 2.
2. **Alias:** the importing file's nearest `tsconfig.json` (or `jsconfig.json`) is used:
   - `paths`: exact patterns win, otherwise the wildcard with the longest prefix. Targets are tried in order. They're relative to `baseUrl` if set, otherwise to the config that declares `paths` (TypeScript ≥ 4.1 behavior). `${configDir}` is supported.
   - `baseUrl`: bare specifiers are looked up under it (e.g. `components/Button` with `baseUrl: "."`), including after a `paths` match fails.
   - `extends` chains (strings or arrays, relative paths only) are followed. Later configs override earlier ones, and `paths` replaces rather than merges.
   - Solution-style configs (no options of their own, only `references`, like Vite's template) use the first referenced config that defines aliases, e.g. `tsconfig.app.json`.
3. **Package:** anything else.

Every candidate path goes through the same file probing: `./x.js` → `./x.ts`, then extensions (`.ts`, `.tsx`, `.d.ts`, … `.js`), then `dir/index.*`. A `paths` pattern that matches but whose targets don't exist (e.g. generated code like `contentlayer/generated`) is shown as an **unresolved alias**. The exception is a catch-all `"*"` pattern, which is treated as a package.

Config files are fetched alongside the sources (up to 60, 64 KB each), only for configs that govern analyzed files, plus their `extends` and `references` targets.

Repositories with no TypeScript sources get an "unsupported" result, and the tree still works.

**Not handled yet:**
- Workspace packages (e.g. `@acme/ui` resolved through `package.json` workspaces or `exports` rather than `paths`).
- `extends` from npm packages (e.g. `@tsconfig/next`): we don't have `node_modules`.
- tsconfig `include`/`exclude`: the nearest config is used even for files it excludes.
- `package.json` `imports` (`#subpath`).
- Dynamic `import()` / `require()` calls, and JavaScript sources.

### Dependency graph

The graph is centered on the selected file: the files that import it on the left, the files it imports on the right. It's built in the browser from the same `/api/repo/imports` response as the side panel; there's no extra request.

- **Synchronized selection:** clicking a node makes it the new center, selects it in the file tree (expanding its folders) and updates the side panel. Selecting in the tree or panel updates the graph, and Back works across all three.
- **Zoom and pan:** drag to pan with a mouse or pen (also when starting on a node). Ctrl/⌘ + scroll or a trackpad pinch zooms around the cursor. Plain scrolling always scrolls the page, even after clicking the graph, and shows a short "Ctrl + scroll to zoom" hint. On touch screens one finger scrolls the page and two fingers pan and pinch-zoom the graph. The −, + and Fit buttons work too, and with the graph focused `+`/`-` zoom, `0` fits and the arrow keys pan.
- **Readable by default:** each side wraps into columns of up to 12 files. After 24 files a side shows a "+N more · Show all" node. The initial view doesn't zoom out below 65%; Fit shows everything. When the whole graph doesn't fit at that zoom, the first view frames the selected file and the nearest column on each side, and any side that is still partly off-screen gets a button (for example "← 15 importers" or "2 imports →") that pans to its next hidden column. On phones, where neither side fits next to the selected file, these buttons are how you reach both directions.
- **Edge styles:** green = imports the selected file, indigo = imported by it, amber two-way = both (a cycle, listed first so it's never hidden), dashed = type-only. Nodes are labeled `alias` or `type`; gray file icons mark files whose own imports weren't analyzed (e.g. `.css`, `.json`, `.js`).
- Layout and viewport math live in `src/lib/graph/focus-graph.ts` (pure, unit-tested). Rendering is plain HTML nodes over an SVG edge layer, with no graph library.

### Caching

`src/lib/cache.ts` is a small in-memory LRU cache of promises. Concurrent requests share one fetch, and failed requests are never cached. Commit-addressed data (trees, analysis results) is cached for hours because it never changes. Repository metadata and branch heads are cached for 1–5 minutes. The cache is per server instance and resets on restart.

Every route checks that the repository is public (`getRepoSummary`, cached for 5 minutes) **before** returning any cached tree, analysis or preview, so a repository that turns private is refused within 5 minutes.

Availability safeguards (`src/lib/github/client.ts`, `src/lib/analysis/analyze.ts`):

- "Not found" answers (missing, private or internal repositories; commits not in the repository) are remembered for 2 minutes, at most 500 entries.
- After GitHub reports the API rate limit as exhausted, no API calls are made until the reset time (at most 15 minutes).
- At most 4 uncached import analyses run at once; more return `busy` (503) and can be retried.

These live in each server instance's memory. **They are not a global rate limit:** on Vercel, every function instance has its own counters, and they reset when an instance starts. For a public deployment under abuse, add a rate-limiting rule in the Vercel Firewall.

### API

`GET /api/repo/tree?repo=<url or owner/name>`

```jsonc
// 200
{ "ok": true, "data": { "repo": { "fullName": "vercel/swr", "defaultBranch": "main", ... },
                        "ref": "main", "sha": "…", "truncated": false,
                        "entries": [{ "path": "src/index.ts", "type": "file", "size": 123 }, ...] } }
// 4xx / 5xx
{ "ok": false, "error": { "code": "not_found", "message": "…" } }
```

`GET /api/repo/imports?repo=<owner/name>&commit=<40-char sha>` (`commit` is optional and defaults to the default branch head)

```jsonc
// 200
{ "ok": true, "data": {
    "status": "ok",                      // or "unsupported" (with "message")
    "commit": "…",
    "imports":    { "src/a.ts": [
        { "specifier": "./b", "resolved": "src/b.ts", "kind": "relative", "typeOnly": false, "reexport": false, "line": 3 },
        { "specifier": "@/lib/utils", "resolved": "src/lib/utils.ts", "kind": "alias", "typeOnly": false, "reexport": false, "line": 4 },
        { "specifier": "react", "resolved": null, "kind": "package", "typeOnly": false, "reexport": false, "line": 5 } ] },
    "importedBy": { "src/b.ts": ["src/a.ts"], "src/lib/utils.ts": ["src/a.ts"] },
    "skipped":    { "src/huge.ts": "too_large" },   // per-file skips; over-limit files are only counted
    "aliasConfigs": [{ "path": "tsconfig.json", "baseUrl": null, "paths": [{ "pattern": "@/*", "targets": ["src/*"] }] }],
    "stats": { "sourceFiles": 193, "analyzedFiles": 193, "skippedFiles": 0, "overLimit": 0, "internalEdges": 235,
               "unresolved": 0, "aliasResolved": 46, "configFiles": 9, "durationMs": 1889 },
    "limits": { "maxFiles": 800, "maxFileBytes": 262144, "maxTotalBytes": 12582912 },
    "treeTruncated": false,
    "packageEntries": [{ "field": "exports", "target": "./dist/index/index.mjs" }] } }
```

`GET /api/repo/file?repo=<owner/name>&commit=<40-char sha>&path=<file path>`

```jsonc
// 200 (text, too large, or binary)
{ "ok": true, "data": { "status": "ok", "path": "README.md", "size": 3740, "text": "…" } }
{ "ok": true, "data": { "status": "too_large", "path": "…", "size": 643657, "limit": 262144 } }
{ "ok": true, "data": { "status": "binary", "path": "app/favicon.ico", "size": 39535 } }
// 400 invalid input · 404 repository, commit or file not found
```

How the preview endpoint is locked down (`src/lib/preview/`):

- **Inputs are validated on the server:** `repo` is parsed like the other endpoints (owner/name only, no arbitrary URLs), `commit` must be a full 40-character SHA, and `path` must be a plain relative path: no `..`, `.` or empty segments, no leading slash, backslashes or control characters, at most 1,024 characters.
- **Only real files of public repositories:** the server checks that the repository is public, loads that commit's tree from GitHub (a commit from another repository returns 404) and requires `path` to be a file in it. The client's file list is never trusted.
- **Size limit of 256 KiB:** files larger than that by the tree's size are refused without downloading. The download itself is streamed and cancelled as soon as it passes 256 KiB.
- **Binary files are refused** by extension (images, fonts, archives, …) and by content (a NUL byte or invalid UTF-8).
- **No credentials upstream:** file content comes from raw.githubusercontent.com with no token. The GitHub token is only used for the repository and tree API calls, and is never included in responses or logs.
- **Caching:** successful results are cached in memory per `repo@commit:path` (40 entries; the path stays case-sensitive). The public-only check runs before every cache lookup. Responses are sent with `Cache-Control: private, max-age=300`, matching the 5-minute visibility check, so shared caches never keep them. Errors are never cached (`no-store`).

Error codes (all endpoints): `invalid_input` (400), `not_found` (404), `rate_limited` (429), `unauthorized`, `upstream_error`, `network_error` (502), `busy` (503, imports only).

Security headers (`next.config.ts`, every response): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and a limited CSP (`frame-ancestors`, `object-src`, `base-uri`, `form-action`). `X-Powered-By` is off. There is no `script-src` policy yet (see [SECURITY_PASS.md](SECURITY_PASS.md)).

Accepted input formats: `https://github.com/owner/repo`, `github.com/owner/repo`, `…/repo.git`, `git@github.com:owner/repo.git`, URLs with extra path such as `/tree/main/src` (the extra path is ignored for now), and `owner/repo`.

## Project structure

```
src/
  app/
    page.tsx                  Homepage
    layout.tsx, globals.css
    api/repo/tree/route.ts    GET file tree (thin wrapper around lib/github)
    api/repo/imports/route.ts GET import analysis (thin wrapper around lib/analysis)
    api/repo/file/route.ts    GET read-only file preview (thin wrapper around lib/preview)
  components/
    RepoExplorer.tsx          Input form + loading / error states
    RepoWorkspace.tsx         Result view: header, tree, graph, side panel, shared selection + back history
    FileTree.tsx              Collapsible, selectable file tree with search and filters (controlled)
    FilePreviewDialog.tsx     Read-only file preview in a native <dialog>
    DependencyGraph.tsx       Interactive graph around the selected file (zoom, pan, click to navigate)
    ImportPanel.tsx           Imports / importers side panel with navigation
    icons.tsx
  lib/
    analysis/
      analyze.ts              Server-only: limits, file download, caching
      imports.ts              Pure: TS compiler parsing + import/importedBy index (resolver injected)
      resolve.ts              Pure: path helpers, file probing, relative resolution
      tsconfig.ts             Pure: tsconfig parsing, extends/references, baseUrl/paths resolver
      sources.ts              Which files are analyzed and in what order (client-safe)
      types.ts                Shared analysis types
    cache.ts                  In-memory LRU promise cache with TTL, expiring map, concurrency limit
    log.ts                    Log-safe error descriptions (name and message only)
    github/
      client.ts               Server-only GitHub API access, error mapping, caching
      parse.ts                URL / owner-name parsing (shared by client and server)
      types.ts                Shared types and the API response shape
      index.ts                Server entry point
    graph/focus-graph.ts      Pure: neighbors of a file, graph layout, pan/zoom math
    file-tree.ts              Flat path list → nested sorted tree
tests/                        Unit tests (parsing, tree building, import analysis, path aliases, graph layout, cache,
                              and security regressions against a fake GitHub in security.test.ts)
tests/support/server-only.mjs Lets Node's test runner load server-only modules
.claude/settings.json         Claude Code deny rules for .env and .env.* files (see SECURITY_PASS.md)
```

All GitHub access lives in `src/lib/github/`. `client.ts` and `analysis/analyze.ts` import `server-only`, so the build fails if either is ever imported into client code. The TypeScript compiler is never shipped to the browser.

## Deploying to Vercel

The app is a standard Next.js project with no database and only one optional environment variable, so Vercel's defaults work. The import analysis route sets `maxDuration = 60` seconds, which is within every Vercel plan's limits.

**Set `GITHUB_TOKEN` in production.** Without it, GitHub allows 60 requests per hour per IP, and Vercel functions share outbound IPs, so a public deployment will hit "GitHub rate limit reached" quickly. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with **Public repositories (read-only)** access and no extra permissions.

### Option A: Vercel dashboard (Git integration)

1. Push the code: `git push origin main`.
2. Go to [vercel.com/new](https://vercel.com/new), sign in with GitHub, and import the `repo-compass` repository. Vercel detects Next.js; keep the default build command (`next build`), output settings and root directory.
3. Under **Environment Variables**, add `GITHUB_TOKEN` with your token (Production, and Preview if you want previews to work too).
4. Click **Deploy**. Later pushes to `main` redeploy automatically.

### Option B: Vercel CLI

```bash
npm i -g vercel
vercel login
vercel link                       # create or link the project
vercel env add GITHUB_TOKEN production
vercel --prod                     # build and deploy, prints the live URL
```

### Verify the deployment

1. Open the live URL and enter `vercel/swr`. The file tree should load, followed by the import analysis ("Files analyzed 193 / 193").
2. Click a file, then a node in the graph: the tree and side panel should follow.
3. `https://<your-app>/api/repo/tree?repo=vercel/swr` should return `{"ok":true,...}`.

If you see "GitHub rate limit reached", `GITHUB_TOKEN` is missing or wasn't applied: environment variable changes need a redeploy. "GitHub authentication failed" means the token is invalid or expired.

## Private repositories

**Repo Compass supports public GitHub repositories only.** This is deliberate, and it's enforced on the server: a repository that GitHub reports as private or internal is treated as not found, even if the server's token could read it.

### What users see

Every unavailable repository gets the same message: *GitHub couldn't find a public repository named "owner/name". Check the owner and name. Repo Compass can only open public repositories, so private repositories show this message too.* A 404 can mean a typo, a renamed or deleted repository, or a private one. The app doesn't try to guess which. A private repository also gets this message on purpose, so the app never reveals whether a private repository exists.

### Why it's deferred

Supporting private code safely needs more than a token with more permissions:

- **Authentication per user:** each visitor would sign in with GitHub. Giving the shared server token (`GITHUB_TOKEN`) access to private repositories would let *anyone* using the site read whatever that token can read. That token stays limited to public, read-only access.
- **Authorization on every request:** each API call and file download has to use the signed-in user's own credentials, so GitHub decides what that user may see. The app must never check access once and then reuse the result for other users.
- **User-isolated caching:** today's in-memory caches (`src/lib/cache.ts`) are shared by every visitor and keyed only by `owner/repo@commit` (and file path). The file preview's `Cache-Control` header already excludes shared caches. Even so, private data in these caches would leak across users.
- **Secure session handling:** sign-in state, token storage and refresh, logout and revocation, and protection against cross-site request forgery. None of that exists yet, and it's more than this course project can build and review responsibly.

### A possible future design

1. **GitHub App with user-to-server tokens.** Users sign in through a GitHub App and install it only on the repositories they choose. The app requests the least privilege it needs: read-only *Contents* and *Metadata*, nothing else.
2. **Tokens stay on the server.** They're kept in an encrypted, `HttpOnly`, `SameSite` session cookie or a server-side session store, never in client JavaScript, URLs or logs. They're refreshed and revoked through GitHub's APIs, and logging out deletes them.
3. **Every request uses the user's token.** The tree, analysis and file preview endpoints make each GitHub request with the signed-in user's token, so GitHub enforces access on every request.
4. **Per-user caches.** Private results are either not cached, or cached under keys that include the user (or installation) ID, with short lifetimes. They're always sent with `Cache-Control: private, no-store`, never through a CDN.
5. **Security review before launch:** a threat model, a review of the session and CSRF protections, rate limits per user, and tests showing that one user can never see another user's private data.

## Known limitations

- Public repositories only (see [Private repositories](#private-repositories)), and only the default branch.
- Only TypeScript sources are parsed. JavaScript-only repositories show the file tree with an "unsupported" note. Dynamic `import()`, `require()` calls and workspace packages aren't resolved (see [Module resolution](#module-resolution)).
- At most 800 files are analyzed per repository (256 KB per file, 12 MB total); larger repositories get a partial analysis, which the UI points out.
- GitHub truncates recursive trees for very large repositories (e.g. `torvalds/linux`). The UI shows a warning when that happens.
- Import analysis covers TypeScript files and relative + tsconfig-alias imports (see above). Large repositories are analyzed only partially, and the panel says so.
- The cache is in memory and per server instance; on Vercel each function instance starts cold, so the first analysis of a repository takes a few seconds.
- Availability safeguards are per instance, not a global rate limit, and caches are bounded by entry count rather than bytes (see [SECURITY_PASS.md](SECURITY_PASS.md)).
- The graph shows direct neighbors only (one hop in each direction).
