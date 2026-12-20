# Verification report

## Phase 2 — 2026-12-20

Code0 supplied one LOW-confidence review finding in the sign-in controller. It was verified and fixed during the follow-up below; Code0 did not provide test output in the supplied summary.

### Code0 concurrent sign-in finding follow-up — 2026-12-20

| Command | Actual result |
| --- | --- |
| `npm.cmd test` | PASS: 56 tests in 3 files (46 server, 10 client), Vitest 5.1.2 |
| `npm.cmd run lint` | PASS: client/server source and tests |
| `npm.cmd run format:check` | PASS after formatting auth/session changes |

Added three real MongoDB-backed cases: sequential sign-in rotates an existing session and invalidates its old JWT; concurrent requests using the same cookie leave exactly one accepted token version; stale old-cookie logout cannot remove a just-rotated session. The session row's atomic replacement is the single-document race arbiter. Separate browser/device cookies retain independent sessions. Both concurrent responses may be sent, but the version that wins the final database replacement is the one accepted by `/auth/me`.

| Command/check | Actual result |
| --- | --- |
| `npm.cmd test` | PASS: 53 tests in 3 files (43 server, 10 client), Vitest 5.1.2 |
| `npm.cmd run lint` | PASS: client/server source and tests, including React hook and unused-variable rules |
| `npm.cmd run format:check` | PASS: configured source/test/script paths |
| `npm.cmd run build` | PASS: Vite 7.3.8 production client bundle |
| `npm.cmd audit --json` | PASS: 0 vulnerabilities in the final fresh registry response |
| `npm.cmd ls --depth=0` | PASS: no invalid/missing direct dependencies reported |
| Local startup | PASS: replica set on 27018, API on 5000, Vite on 5173 |
| Local restart | PASS: development replica set restarted using its persisted data directory; API reconnected |
| HTTP smoke checks | PASS: API `/api/health` directly and through Vite proxy returned success; frontend HTML returned 200 |
| Environment exclusion | PASS: `git check-ignore server/.env` confirms generated secret is ignored |

The server runs real bcrypt/JWT logic, Supertest HTTP, Socket.IO clients, and temporary real MongoDB databases. Phase 2 tests use a replica set for actual transaction behavior. They cover registration, duplicates, invalid data, login, invalid credentials, cookie flags, session expiry/revocation, exact-origin protection, request size/JSON errors, rate limits, private-workspace access, role restrictions, invitation hashing/acceptance/expiry/revocation, duplicate acceptance races, role preservation, partial-update preservation, member leave, atomic cleanup, deletion/acceptance races, socket origin/auth/payload checks, per-event session revalidation, leave/logout disconnection, and socket rate limiting. Earlier schema-index tests are included in the 43 server tests.

Frontend tests mock authentication/API responses and cover login input, server error display, password byte limits, protected routes, loading, dashboard API data/empty/error/retry states, workspace creation, and explicit invitation acceptance. They are not real-browser end-to-end tests. No manual two-browser or visual checks are claimed. GitHub Actions is configured but has not run remotely.

Observed failures and resolutions:

- Bulk invitation fixtures exceeded the real per-IP rate limit. The fixture app now uses a higher injected limit; separate tests verify authentication/invitation limiter behavior. Production limits remain unchanged.
- Workspace PATCH creation defaults could reset omitted fields. PATCH now uses explicit optional fields without defaults; a regression test checks preserved description/language and rejects empty patches.
- The existing machine database on 27017 is standalone. The development helper initially selected another port silently; setup now uses separate port 27018 and rejects unexpected port selection. An old helper data directory contained the prior replica-set configuration; the fixed-port helper uses `.local-mongo/rs0-27018`. No existing user database was modified or deleted.
- Two formatting checks needed a second formatting pass; final format check passes.
- Original dependencies had 11 audit findings. Updated Mongoose, mongodb-memory-server, Vitest, and jsdom; removed unused nodemon. Fresh audit still identified Monaco's bundled DOMPurify, despite an earlier npm install summary reporting zero. Removed unused Monaco/y-monaco bindings from Phase 2 (re-evaluate compatible patched versions at Phase 3). The final fresh audit reports zero; this is not a guarantee of security.

Current development runtime uses a generated local-only environment secret, never included in this report or version control. Editor/collaboration/chat/execution tests remain pending their implementation.

## Code0 checkpoint 1 follow-up — 2026-12-20

Historical baseline below; its limitations describe the earlier milestone, not the current Phase 2 state.

| Command | Actual result |
| --- | --- |
| `npm.cmd run test --workspace=server` | PASS: 1 test file, 6 tests; Vitest 3.2.7 |
| `npm.cmd run lint` | PASS: current client and server source lint configuration |
| `npm.cmd run build` | PASS: Vite 7.3.8 client production build |
| `git diff --check` | PASS for tracked changes before this report |

The schema tests use mongodb-memory-server to start a real temporary MongoDB process, build indexes, and exercise duplicate inserts and conflicting updates. No external MongoDB instance or production data is used. ObjectIds in these isolated tests are fixtures, not complete persisted users/workspaces; foreign-reference integrity is not under test.

Covered: owner uniqueness within a workspace, multiple editors/viewers, separate workspace ownership, membership uniqueness, conflicting owner promotion, and actual index definitions for member lookup, invitation lookup/TTL, and message history.

Not verified: authentication, REST/socket authorization, actual invitation acceptance/expiry enforcement, transactions, deletion concurrency, Yjs, frontend workflows, and remote execution. These features remain unimplemented. No whole-project test-suite pass is claimed; no client tests exist yet.

Existing baseline concerns remain: client lint disables no-unused-vars and lacks React-specific lint rules; dependency installation previously reported 11 audit findings that have not been resolved. This follow-up does not establish production readiness.
