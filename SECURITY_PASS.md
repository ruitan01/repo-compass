# Repo Compass — Final security pass

MPCS 51238 (Design, Build, Ship), part of issue #10. Date: 2026-12-01.
Reviewed version: `main` at `4f1fac9`. Fixes: `c333e92`, `679c44e`, `8c062ac`, `cecbdcc`.
Production: https://repo-compass-b65e.vercel.app

> **Who did this review.** An AI coding assistant (Claude Code, Claude Opus 5.5) ran the review in a fresh session, at the project owner's request. The owner approved the fixes before they were made. The review did not rely on earlier security notes, documentation or passing tests. It read the implementation itself. This is a course-project review, not a professional penetration test.

## 1. Method

- **Code review** of every server and client file that handles input, network requests, caching or rendering:
  - the three API routes (`src/app/api/repo/{tree,imports,file}/route.ts`);
  - the GitHub client (`src/lib/github/`), the cache (`src/lib/cache.ts`), the preview (`src/lib/preview/`) and the import analysis (`src/lib/analysis/`);
  - every component that renders repository data;
  - `next.config.ts`, `package.json` and the lockfile.
- **Secrets:** `.gitignore` was checked, and all tracked files, the full Git history (every branch) and the built client bundle (`.next/static`) were searched for token patterns (`ghp_…`, `github_pat_…`, `GITHUB_TOKEN=…`). Matches were classified by shape and length without printing any value. No `.env` file was opened.
- **Agent configuration:** the project and user Claude Code settings were checked for `permissions.deny` rules.
- **Dependencies:** `npm audit` with and without dev dependencies.
- **Local, controlled tests:**
  - offline probes of the input validators (lookalike hosts, `user:pw@`, `javascript:`, `..`, encoded paths, control characters);
  - a local production server (`next build && next start`) probed with invalid inputs only, plus one small public repository;
  - regression tests that use an in-memory fake of GitHub.
- **Production:** a short smoke test and header checks. No load testing, no private repositories, and no changes to token permissions.

## 2. Which course security requirements apply

Repo Compass is a read-only explorer for **public** GitHub repositories. It has no accounts, no database, no AI model and no write operations.

| Requirement | Applies? | Reason |
|---|---|---|
| Secrets kept out of code, history, client bundle, logs and responses | **Yes** | The server uses an optional `GITHUB_TOKEN`. |
| Agent deny rules for `.env` files | **Yes** | The project is developed with an AI coding agent. |
| Server-side input validation (repo, commit SHA, file path) | **Yes** | All three routes take user input that reaches upstream URLs. |
| SSRF, path traversal, unsafe redirects | **Yes** | The server fetches from GitHub based on user input. |
| Authorization (public-only access) | **Yes** | The shared server token must never expose private or internal repositories. |
| XSS / safe rendering | **Yes** | Repository names, paths, file contents and error messages are rendered. |
| Rate limiting, DoS, quota exhaustion, resource limits | **Yes** | Each request spends the shared GitHub quota and serverless time. |
| Caching safety | **Yes** | In-memory caches are shared by all visitors. |
| Dependency vulnerabilities, production headers | **Yes** | |
| User authentication, sessions, CSRF | **No** | There are no accounts and no state-changing requests. All endpoints are read-only `GET`s. Private-repository support, which would need per-user GitHub sign-in, is deliberately deferred (README, "Private repositories"). |
| Database security (injection, access control, backups) | **No** | There is no database. |
| AI-model security (prompt injection, output handling) | **No** | The app calls no AI model. Repository content is never sent to one. |

## 3. Findings, fixes and status

Ordered from most to least serious. "Confirmed" means shown by code reading and a failing regression test, or by a local probe. "Theoretical" means plausible but not demonstrated.

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | **Medium** (High if the token can read private repos) | The imports route skipped the public-only check when a `commit` was supplied | **Fixed** (`c333e92`) |
| 2 | **Medium** | No rate limiting: one client could use up the shared GitHub quota and server resources | **Mitigated** (`c333e92`); no global rate limit (see §5) |
| 3 | Low | Caches limited by entry count, not bytes | **Not changed** (documented) |
| 4 | Low | Preview cache keys lowercased file paths | **Fixed** (`c333e92`) |
| 5 | Low | Cached results survived a repository turning private (up to 6–12 h) | **Fixed** (`c333e92`); a ≤ 5-minute delay remains |
| 6 | Low (course requirement) | No Claude Code deny rules for `.env` files | **Fixed** (`8c062ac`) |
| 7 | Low | Missing security headers; `X-Powered-By` sent | **Fixed** (`679c44e`); no script CSP (see §5) |
| 8 | Low (theoretical) | Analysis downloads had no byte cap and followed redirects | **Fixed** (`c333e92`) |
| 9 | Info | Two routes logged whole error objects | **Fixed** (`c333e92`) |
| 10 | Info | Dev-only `cross-spawn` advisory (GHSA-ghv9-86vm-4v8m) | **Fixed** (`cecbdcc`) |

### 1. Imports route bypassed the public-only check (confirmed)

- **Where:** `src/app/api/repo/imports/route.ts`, `src/lib/analysis/analyze.ts`, `src/lib/github/client.ts` (`getTreeAtCommit`).
- **Evidence:** with `&commit=<sha>`, the route called `analyzeRepoImports` directly. It never called `getRepoSummary`, which is where `private` / `visibility !== "public"` is refused. The tree request still sent `GITHUB_TOKEN`.
- **Impact:** if the deployed token can read a private or internal repository, anyone who knows one of its commit SHAs could get that repository's file paths. Contents would not leak, because raw downloads carry no token, but every path would be listed as `fetch_failed`. The response would also confirm that the repository exists. The likeliest target is a repository that was once public, since its SHAs are already known. With the token the README prescribes (fine-grained, "Public repositories (read-only)"), GitHub answers 404, so the deployment was not exploitable as configured. The code's own guarantee did not hold, though.
- **Fix:** `analyzeRepoImports` now awaits `getRepoSummary(repo)` before looking up or running the cached analysis, with or without `commit`.
- **Verified:** tests "import analysis with an explicit commit refuses a private/internal repository". The fake GitHub serves the tree to show that a capable token is the risk. The tests assert a 404 and that no tree or raw request was made. With the fix temporarily removed, both tests fail.

### 2. No rate limiting or upstream quota protection (confirmed design gap, not load-tested)

- **Where:** all routes; `src/lib/cache.ts` (failures are never cached); `src/lib/analysis/analyze.ts` (up to about 860 downloads per cold analysis; `maxDuration = 60`).
- **Impact:** each request for a made-up repository cost one GitHub API call. Repeating the same bad request also cost one call every time. About 5,000 requests an hour from one client would use up the shared 5,000/hour token quota, and every visitor would see "rate limit reached." Cold analyses of different commits could also run without limit, each using up to about 12 MB and 60 s of function time.
- **Fix:** small, process-local safeguards that fit the current architecture:
  - **Negative cache:** `not_found` answers (missing, private or internal repositories, and commits that aren't in the repository) are remembered for **2 minutes**. The cache holds at most 500 entries.
  - **Rate-limit pause:** after GitHub reports the quota exhausted (429, or 403 with `x-ratelimit-remaining: 0`), the server makes **no further API calls** until the reported reset time, waiting at most 15 minutes.
  - **Concurrency cap:** at most **4 uncached analyses** run at once per server instance. Extra requests fail fast with a new `busy` error (503) and are not cached, so a retry works. Cached results are not limited.
- **Verified:** tests "a missing repository is remembered briefly…", "a commit that isn't in the repository is remembered briefly", "uncached analyses beyond the concurrency cap fail fast with 'busy'…", and "after GitHub reports the rate limit as exhausted, no further API calls are made until the reset".
- **Not fixed:** these controls are **per server instance**, not a global rate limit (see §5).

### 3. Caches limited by entry count, not bytes (theoretical)

- **Where:** `treeCache` (30 entries) in `client.ts`, `analysisCache` (30), `previewCache` (40).
- **Impact:** a recursive tree can have about 100,000 entries, so 30 cached huge trees could plausibly use hundreds of MB on one instance. This is an estimate; it was not measured.
- **Status:** not changed. A byte-based cache is a larger change than this deadline allowed. The concurrency cap and negative cache reduce how fast an attacker can fill the caches, but they don't bound memory.

### 4. Preview cache confused files whose names differ only in case (confirmed)

- **Where:** `src/lib/preview/preview.ts`. The cache key `owner/name@commit:path` was lowercased as a whole.
- **Impact:** `README.md` and `readme.md` shared one cache entry, so the preview could show the wrong file. Only a repository's owner can arrange this, and only within their own repository.
- **Fix:** only the owner and repository name are lowercased, because GitHub treats them case-insensitively. Paths keep their case.
- **Verified:** test "preview cache keys keep file paths case-sensitive". It fails with the old key.

### 5. Stale visibility in caches (confirmed)

- **Where:** the visibility check ran inside cached work: previews were cached for 6 h and analyses for 12 h. Browsers could keep a preview for 1 h (`private, max-age=3600, immutable`).
- **Fix:** the public-only check now runs **before every cache lookup** in the preview and the analysis. The tree route already did this. The repository-metadata cache keeps its short **5-minute TTL**. The preview's browser cache is now `private, max-age=300`. The tree and imports responses are `no-store`.
- **Remaining delay (documented):** a repository that turns private is refused by the server within **5 minutes**, the metadata TTL. During those minutes, earlier cached results can still be served. A browser that already loaded a preview may keep showing it for up to 5 minutes. Answers for missing repositories are remembered for 2 minutes, so a newly created or newly public repository can take up to 2 minutes to appear.
- **Verified:** test "cached analysis and preview are refused once a repository turns private (after the 5-minute metadata TTL)". It uses fake timers, and it also confirms the documented delay. It fails without the fix.

### 6. No agent deny rules for `.env` files (confirmed)

- **Evidence:** the project had no `.claude/settings.json`, and the user-level settings had no `deny` rules. No `.env*` file exists in the working copy, so nothing was exposed.
- **Fix:** a committed `.claude/settings.json` denies `Read` and `Edit` for `./.env`, `./.env.*`, `**/.env` and `**/.env.*`.
- **Verified:** in this session, Claude Code refused both a `Read` of a `.env.*` path and a shell command that would have written a dummy `.env.*` file. The dummy file was never created, and no real secret was involved.
- **Scope and limits:**
  - The rules apply to Claude Code sessions in this repository. They don't apply to other tools or editors, or to a person.
  - They are a guardrail, not a sandbox. A determined shell command (another interpreter, an unusual path) may not match a pattern. They don't replace `.gitignore`, which keeps `.env*` out of Git.
  - They also block `.env.example`. That is acceptable here, because the README documents the one variable.

### 7. Security headers (confirmed)

- **Fix:** `next.config.ts` sets `poweredByHeader: false` and adds the following to every response:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - a restrictive `Permissions-Policy`
  - a **limited** CSP: `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`

  Vercel adds HSTS.
- **Deliberately not added:** a `script-src` / `default-src` policy. Next.js uses inline scripts, which would need nonces and separate testing. An untested strict CSP could break the app right before the deadline.
- **Verified:** `curl -I` locally and on production (§4).

### 8. Analysis downloads were not bounded (theoretical)

- **Fix:** `getFileText` now uses the same bounded, redirect-refusing reader as the preview (`getFileBytes` → `readWithLimit`, `redirect: "error"`). Each caller passes its own size limit: 256 KiB for sources and `package.json`, 64 KiB for tsconfig files.
- **Verified:** test "analysis downloads are bounded and refuse redirects".

### 9. Error logging (confirmed)

- **Fix:** all three routes now log only `name: message` through `src/lib/log.ts`. No error objects, causes or stacks are logged. Responses were already generic for unexpected errors.

### 10. Dev-only `cross-spawn` advisory (confirmed)

- **Fix:** `npm update cross-spawn` moved it from 7.0.6 to 7.1.2, a semver-compatible update required by `eslint`. The only lockfile change is that package. Neither `npm audit fix --force` nor any major upgrade was used.

## 4. Verification evidence

| Check | Result |
|---|---|
| `npm test` | **91 / 91 pass** (78 existing + 13 new in `tests/security.test.ts`) |
| Mutation check | With the visibility and cache-key fixes temporarily reverted, **4 security tests fail**. They pass again with the fixes. |
| `npx tsc --noEmit` | pass |
| `npm run lint` | pass |
| `npm run build` | pass |
| `npm audit --omit=dev` | **0 vulnerabilities** |
| `npm audit` (including dev) | **0 vulnerabilities** (was 1 critical, dev-only) |
| Secrets in Git history / tracked files | none. The only matches are the README placeholder `github_pat_xxx` in two commits. |
| Token in client bundle | none (`.next/static` contains no `GITHUB_TOKEN`, `api.github.com` or `Authorization`) |
| Local production server | headers present, `X-Powered-By` absent; invalid repo, SHA and path → 400; `sindresorhus/ky` loads, analyzes (98 files, 180 edges) and previews |

**Production (https://repo-compass-b65e.vercel.app, after `cecbdcc` deployed):**

- **Headers on `/`:** CSP (frame-ancestors etc.), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS. No `X-Powered-By`.
- **`/api/repo/file`:** `Cache-Control: private, max-age=300` and `nosniff`. **`/api/repo/imports`:** `Cache-Control: no-store`.
- **Rejected inputs:** `path=../../etc/passwd` → 400 `invalid_input`. A path that isn't in the tree → 404. A missing repository → 404 with the uniform public-only message.
- **Browser smoke test** with `vercel/swr`:
  - the repository loads (346 files);
  - import analysis (193 / 193 files, 236 internal imports);
  - file search ("types.ts" → 6 of 346 files);
  - selecting `src/_internal/types.ts` shows the graph with the "← 15 importers" button;
  - clicking the `index.ts` graph node navigates there, and the panel and the hidden-by-filter notice update;
  - "Preview file" shows `src/index/index.ts` as read-only plain text.

## 5. Checks that passed (no change needed)

- **Token handling:** `GITHUB_TOKEN` is read only in `src/lib/github/client.ts`, behind `import "server-only"`. It is used only for `api.github.com` calls, never sent to raw.githubusercontent.com, and never returned or logged. `.env*` is git-ignored.
- **SSRF:** requests go only to two fixed hosts. Owner and name must match GitHub's naming rules, every URL segment is encoded, and commits must be 40 hex characters. Lookalike hosts, credentials in URLs and other schemes are rejected.
- **Path traversal:** `..`, `.`, empty segments, leading slashes, backslashes and control characters are rejected. A path must also be a file in that commit's tree, checked on the server, and is re-encoded in the upstream URL.
- **Redirects:** the app has no user-controlled redirects. Raw downloads refuse redirects. API redirects stay on `api.github.com`, and Node's `fetch` drops `Authorization` on cross-origin redirects.
- **XSS:** there is no `dangerouslySetInnerHTML` and no Markdown/HTML rendering. File contents are rendered as text, and React escapes repository names, paths and error messages. Links come from GitHub's `html_url` plus encoded paths, with `rel="noreferrer"` on `target="_blank"`.
- **Preview limits:** 256 KiB is enforced three times (tree size, `content-length`, streamed read with cancellation). Binary files are detected by extension, a NUL byte, or invalid UTF-8. Upstream timeouts are 15 s, and identical requests in flight share one fetch.
- **Uniform not-found message:** private, internal and missing repositories get the same 404 text.

## 6. Unresolved risks and accepted limitations

1. **No global rate limit.** The negative cache, rate-limit pause and concurrency cap live in each server process's memory. Vercel runs many short-lived instances, so these controls don't add up across instances, and they reset whenever an instance starts. A distributed client using **distinct** made-up repository names can still spend one API call per name and use up the shared quota. A real per-IP limit would need shared state or the Vercel firewall (WAF rate-limit rules), which this pass did not add. The README tells deployers to configure a WAF rule if abuse appears.
2. **Memory bounded by entry count only** (finding 3).
3. **Visibility delay of up to 5 minutes** after a repository turns private (finding 5), plus up to 5 minutes in a browser that already loaded a preview.
4. **No script-level CSP** (finding 7).
5. **Client cancellation doesn't stop server work.** An analysis keeps running after its browser request is cancelled. This is intentional so the shared cache still gets the result, and it is bounded by the concurrency cap and `maxDuration`.
6. **The token's scope is a deployment setting.** Public-only access is now enforced in code on every route. The README still requires a fine-grained, public-only, read-only token as defense in depth. This review did not inspect or change the production token.
7. **Not tested:** behavior under real load, and real private or internal repositories (simulated with a fake GitHub instead).
