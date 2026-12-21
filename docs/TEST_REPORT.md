# Verification report

## Browser IDE and project terminal — 2026-12-21

The workspace now includes a project terminal and restricted Preview panel. JavaScript runs in a sandboxed browser worker; HTML/CSS preview and JSON validation work without a remote provider. Python, C, C++, and Java still use the optional isolated provider. The terminal's workspace commands do not expose the host shell.

`npm.cmd test` passed **81 tests** (63 server, 18 client). `npm.cmd run lint`, `npm.cmd run format:check`, and `npm.cmd run build` passed. A real Edge browser smoke check confirmed JavaScript output, rejection of a network request from the runner, and termination of an infinite loop after five seconds. The build retains the existing Monaco bundle-size warning.

A follow-up workspace check found that Run could read an empty or stale Yjs text object while Monaco showed edited source. Run and `cat` now read the visible Monaco model for the selected file, falling back to Yjs only before the editor mounts. The editor binding is replaced when the Yjs document changes, and `useDocument` does not return an entry for a different file/socket. The client regression test supplies visible Monaco source with an empty Yjs text object. A temporary-account browser walkthrough typed `console.log('Visible output')` in Monaco, clicked Run, and saw `Visible output` in Terminal. The temporary workspace and account were removed after the check.

## Workspace identity and video calls — 2026-12-21

The two reported `Project1` screens referred to two separate workspace IDs: the database records show Jagu owns one and Ram owns the other. The workspace page now displays its owner name. Login/logout changes are broadcast to other tabs in the same browser profile so stale account headers refresh. Separate browser profiles are still required to keep two logins active at once.

Workspace video calls use WebRTC media streams and authenticated Socket.IO signaling. Every call event rechecks live workspace membership; signals can only target a peer in the same call room. The room is limited to six connections. A focused server test verifies authorization, signaling, size limits, and leaving the call.

Latest check: `npm.cmd test` passed with **76 tests** (63 server, 13 client) when the existing MongoDB binary was selected through `MONGOMS_SYSTEM_BINARY`. `npm.cmd run lint`, `npm.cmd run format:check`, and `npm.cmd run build` passed. The build retains the Monaco bundle warning. Live camera/microphone and cross-network media connectivity were not exercised in this automated run.

## Final verification and browser walkthrough - 2026-12-21

Code0 identified that chat send ignored the persisted REST response and relied only on a Socket.IO echo. `WorkspacePage.sendMessage` now appends the returned message immediately, using message-ID deduplication shared with the socket listener. The sender sees a successful send while disconnected, and a later socket echo does not duplicate it.

| Command                    | Actual result                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `npm.cmd test`             | PASS: 75 tests (62 server across 3 files, 13 client in 1 file)                               |
| `npm.cmd run lint`         | PASS: client and server                                                                      |
| `npm.cmd run format:check` | PASS                                                                                         |
| `npm.cmd run build`        | PASS: production build; main bundle 3.15 MB / 859.92 KB gzip, with Vite large-bundle warning |

The local two-browser walkthrough verified account registration and errors, workspace privacy, settings persistence, editor/viewer invitations, revocation, leave and delete behavior, file-list synchronization, live chat, a REST chat send after a real Socket.IO disconnect, protected-route redirect after logout, dialog focus/Escape, and a 390px viewport. The screenshot and checklist are in `MANUAL_TEST_CHECKLIST.md`.

The walkthrough found that file creation and rename were not broadcast to other workspace members. It also exposed a race where a file event could arrive before the REST create response and display a duplicate. The server now emits `file:changed` after create/rename, and the client uses an ID-based upsert for both socket events and REST responses. Server and client regression tests cover this.

Code0's Phase 5 focused tests cover viewer and cross-workspace file mutation denial, unsupported media type and authenticated unknown routes, concurrent and reconnecting Yjs clients, and provider transport/HTTP/invalid-response/output behavior. Code0 listed 61 server tests at that point; two additional server tests and two client tests now bring the complete workspace run to 62 server plus 13 client tests.

## Phase 4 implementation verification — 2026-12-21

| Command                    | Actual result                                                                    |
| -------------------------- | -------------------------------------------------------------------------------- |
| `npm.cmd test`             | PASS: 65 tests in 4 files (55 server, 10 client), Vitest 5.1.2                   |
| `npm.cmd run lint`         | PASS: client/server source and tests                                             |
| `npm.cmd run format:check` | PASS                                                                             |
| `npm.cmd run build`        | PASS: Vite production build; main bundle about 3.15 MB before gzip / 860 KB gzip |

Phase 4 tests cover authenticated room chat, message persistence/history, outsider denial, editor-only execution authorization, disabled provider records, empty optional configuration, provider bearer requests, response validation, and output bounds. A remote execution provider is not configured in this development environment; code is not run locally.

## Phase 3 implementation verification — 2026-12-20

| Command                    | Actual result                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `npm.cmd test`             | PASS: 59 tests in 3 files (49 server, 10 client), Vitest 5.1.2                                          |
| `npm.cmd run lint`         | PASS: client/server source and tests                                                                    |
| `npm.cmd run format:check` | PASS after Prettier formatting                                                                          |
| `npm.cmd run build`        | PASS: Vite production client build; emitted a large JavaScript chunk warning (about 3.1 MB before gzip) |

Phase 3 server tests include nested file/folder creation and recursive deletion, viewer write denial, two-client Yjs update delivery, snapshot reload from MongoDB, and active document cleanup when a workspace is deleted. The component suite mocks Monaco/Yjs binding imports. A separate two-browser walkthrough verified both Monaco editors mounted and a typed edit appeared in the other tab. Code0's six findings and follow-up fixes are recorded in `CODE0_USAGE.md`.

## Phase 2 — 2026-12-20

Code0 supplied one LOW-confidence review finding in the sign-in controller. It was verified and fixed during the follow-up below; Code0 did not provide test output in the supplied summary.

### Code0 concurrent sign-in finding follow-up — 2026-12-20

| Command                    | Actual result                                                  |
| -------------------------- | -------------------------------------------------------------- |
| `npm.cmd test`             | PASS: 56 tests in 3 files (46 server, 10 client), Vitest 5.1.2 |
| `npm.cmd run lint`         | PASS: client/server source and tests                           |
| `npm.cmd run format:check` | PASS after formatting auth/session changes                     |

Added three real MongoDB-backed cases: sequential sign-in rotates an existing session and invalidates its old JWT; concurrent requests using the same cookie leave exactly one accepted token version; stale old-cookie logout cannot remove a just-rotated session. The session row's atomic replacement is the single-document race arbiter. Separate browser/device cookies retain independent sessions. Both concurrent responses may be sent, but the version that wins the final database replacement is the one accepted by `/auth/me`.

| Command/check              | Actual result                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm.cmd test`             | PASS: 53 tests in 3 files (43 server, 10 client), Vitest 5.1.2                                       |
| `npm.cmd run lint`         | PASS: client/server source and tests, including React hook and unused-variable rules                 |
| `npm.cmd run format:check` | PASS: configured source/test/script paths                                                            |
| `npm.cmd run build`        | PASS: Vite 7.3.8 production client bundle                                                            |
| `npm.cmd audit --json`     | PASS: 0 vulnerabilities in the final fresh registry response                                         |
| `npm.cmd ls --depth=0`     | PASS: no invalid/missing direct dependencies reported                                                |
| Local startup              | PASS: replica set on 27018, API on 5000, Vite on 5173                                                |
| Local restart              | PASS: development replica set restarted using its persisted data directory; API reconnected          |
| HTTP smoke checks          | PASS: API `/api/health` directly and through Vite proxy returned success; frontend HTML returned 200 |
| Environment exclusion      | PASS: `git check-ignore server/.env` confirms generated secret is ignored                            |

The server runs real bcrypt/JWT logic, Supertest HTTP, Socket.IO clients, and temporary real MongoDB databases. Phase 2 tests use a replica set for actual transaction behavior. They cover registration, duplicates, invalid data, login, invalid credentials, cookie flags, session expiry/revocation, exact-origin protection, request size/JSON errors, rate limits, private-workspace access, role restrictions, invitation hashing/acceptance/expiry/revocation, duplicate acceptance races, role preservation, partial-update preservation, member leave, atomic cleanup, deletion/acceptance races, socket origin/auth/payload checks, per-event session revalidation, leave/logout disconnection, and socket rate limiting. Earlier schema-index tests are included in the 43 server tests.

At the Phase 2 baseline, frontend tests mocked authentication/API responses and there were no real-browser end-to-end checks. The later Phase 5 browser walkthrough is recorded at the top of this report. GitHub Actions is configured but has not run remotely because this repository has no GitHub remote.

Observed failures and resolutions:

- Bulk invitation fixtures exceeded the real per-IP rate limit. The fixture app now uses a higher injected limit; separate tests verify authentication/invitation limiter behavior. Production limits remain unchanged.
- Workspace PATCH creation defaults could reset omitted fields. PATCH now uses explicit optional fields without defaults; a regression test checks preserved description/language and rejects empty patches.
- The existing machine database on 27017 is standalone. The development helper initially selected another port silently; setup now uses separate port 27018 and rejects unexpected port selection. An old helper data directory contained the prior replica-set configuration; the fixed-port helper uses `.local-mongo/rs0-27018`. No existing user database was modified or deleted.
- Two formatting checks needed a second formatting pass; final format check passes.
- Original dependencies had 11 audit findings. Updated Mongoose, mongodb-memory-server, Vitest, and jsdom; removed unused nodemon. Fresh audit still identified Monaco's bundled DOMPurify, despite an earlier npm install summary reporting zero. Removed unused Monaco/y-monaco bindings from Phase 2 (re-evaluate compatible patched versions at Phase 3). The final fresh audit reports zero; this is not a guarantee of security.

At the Phase 2 baseline, the development runtime used an ignored local environment secret and editor/collaboration/chat/execution tests were pending. Those features were implemented and tested in later phases; see the current results at the top of this report.

## Code0 checkpoint 1 follow-up — 2026-12-20

Historical baseline below; its limitations describe the earlier milestone, not the current Phase 2 state.

| Command                               | Actual result                                             |
| ------------------------------------- | --------------------------------------------------------- |
| `npm.cmd run test --workspace=server` | PASS: 1 test file, 6 tests; Vitest 3.2.7                  |
| `npm.cmd run lint`                    | PASS: current client and server source lint configuration |
| `npm.cmd run build`                   | PASS: Vite 7.3.8 client production build                  |
| `git diff --check`                    | PASS for tracked changes before this report               |

The schema tests use mongodb-memory-server to start a real temporary MongoDB process, build indexes, and exercise duplicate inserts and conflicting updates. No external MongoDB instance or production data is used. ObjectIds in these isolated tests are fixtures, not complete persisted users/workspaces; foreign-reference integrity is not under test.

Covered: owner uniqueness within a workspace, multiple editors/viewers, separate workspace ownership, membership uniqueness, conflicting owner promotion, and actual index definitions for member lookup, invitation lookup/TTL, and message history.

Not verified: authentication, REST/socket authorization, actual invitation acceptance/expiry enforcement, transactions, deletion concurrency, Yjs, frontend workflows, and remote execution. These features remain unimplemented. No whole-project test-suite pass is claimed; no client tests exist yet.

Existing baseline concerns remain: client lint disables no-unused-vars and lacks React-specific lint rules; dependency installation previously reported 11 audit findings that have not been resolved. This follow-up does not establish production readiness.
