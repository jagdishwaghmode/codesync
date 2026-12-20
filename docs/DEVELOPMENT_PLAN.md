# Development plan

## Phase 1 — reviewed

- [x] Inspect repository and development tools.
- [x] Define a modular client/server workspace structure.
- [x] Create environment templates and security-oriented HTTP bootstrap.
- [x] Define initial Mongoose schema models and critical indexes.
- [x] Receive and preserve Code0 database-architecture feedback.
- [x] Review recommendations, apply scoped index changes, and verify with 6 MongoDB tests.
- [x] User supplied Code0 feedback and authorized Phase 2 on 2026-12-20 ("lets move to phase 2"). Exact prompt/independent-review details not separately supplied; no fabricated record.

## Phase 2 — reviewed and implemented

- [x] Registration/login/logout/current user, bcrypt, JWT cookie sessions, and immediate session revocation.
- [x] Input/config validation, exact-origin mutation protection, rate limits, and centralized errors.
- [x] Transactional workspace creation/update/deletion, membership, expiring/revocable reusable invitations.
- [x] Owner/editor/viewer authorization for available REST and socket operations.
- [x] Authenticated Socket.IO workspace join/leave boundary (document collaboration remains Phase 3).
- [x] Landing, login/register, dashboard, workspace management, invitation acceptance, account, and not-found pages.
- [x] Automated server and frontend tests; lint and client production build.
- [x] Patch confirmed dependency audit findings and restore meaningful React lint checks.
- [x] Document setup/API/security/manual checks and add CI definition.
- [x] Obtain Code0 authentication/authorization feedback and fix its reported LOW concurrent sign-in issue (Checkpoint 2).
- [x] Two-browser workspace collaboration walkthrough (completed during Phase 3 integration).
- [x] Local two-browser functional and viewport walkthrough, with screenshots.
- [ ] Full keyboard, reduced-motion, and screen-reader accessibility audit.

## Subsequent phases

3. File explorer, Monaco, authenticated Yjs/Socket.IO synchronization, and CRDT snapshots (implemented; Code0 findings fixed and locally verified).
4. Real-time workspace chat, secure remote execution-provider adapter, and editor run/output UX (implemented; automated checks pass).
5. Final test review, Code0 testing checkpoint, documentation, and local browser walkthrough (complete; no production deployment or remote repository was supplied).

Phase 3 implementation and Code0 follow-up fixes are complete. Automated coverage exercises nested
file operations, role checks, two-client Yjs synchronization, persisted snapshot reload, and active
document cleanup on workspace deletion. The Code0 response and local verification are recorded in
`CODE0_USAGE.md` and `TEST_REPORT.md`.

Phase 4 provides recent message history, member chat over REST and Socket.IO, and an owner/editor Run
action with bounded remote execution-provider requests. No code executes locally. Configure the
provider URL and token to enable runs; otherwise the API returns a persisted `disabled` record.

Phase 4's Code0 review found that a sender could miss a persisted chat message while Socket.IO was
disconnected. The client now appends the REST response and deduplicates the later socket echo by
message ID. The Phase 5 browser walkthrough also exposed stale file trees for other members and a
REST/socket race that could duplicate newly created files. File create and rename now broadcast to
workspace members, and both REST and socket updates use an ID-based upsert. These fixes and the
verification results are in `CODE0_USAGE.md`, `TEST_REPORT.md`, and `MANUAL_TEST_CHECKLIST.md`.
