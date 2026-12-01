# Document private repository support as a deferred feature (no token changes)

Labels: v2, priority:P1, area:docs, security, user-feedback
Estimate: S (1–2 h)

## Why
Tester feedback: *"is there a way for it to access private repos if given the required permissions?"* Yes, but doing it safely requires per-user authentication, which is out of scope for v2. The existing server `GITHUB_TOKEN` must **not** be given private-repo access: anyone using the site could then read whatever that token can read.

## Scope (documentation and copy only)
- A new README section, "Private repositories (planned)", covering:
  - **Authentication:** a GitHub App with user-to-server OAuth, where users sign in and install the app on the repositories they choose, with read-only Contents and Metadata permissions.
  - **Authorization:** every request uses the signed-in user's token, so GitHub enforces access. Tokens are kept server-side or in encrypted HttpOnly cookies and never reach client JavaScript.
  - **Cache isolation:** today's `PromiseCache` keys by `owner/repo@commit` and is shared by all users. Private data must either bypass the shared cache or be keyed per user/installation, with short TTLs and no CDN caching (`Cache-Control: private, no-store`).
  - Token revocation and logout, per-user rate limits, and threat-model notes.
- Update the 404 message ("private repositories aren't supported yet") to explain why and link to the section.
- Reply to the tester with a summary.

## Acceptance criteria
- [ ] The README section exists and has been checked against the current code (cache keys, headers).
- [ ] No change to the `GITHUB_TOKEN` scope or to server auth code.
- [ ] 404 copy updated; deployed and verified.
