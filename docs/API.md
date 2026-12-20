# Phase 2 API contract

Base: `/api`. Success: `{ success: true, data: ... }`. Errors: `{ success: false, error: { code, message, fields? } }`. DELETE, leave, and logout return HTTP 204 with no body. Invalid payloads/IDs/query fields return 400; missing authentication 401; insufficient role 403; inaccessible workspaces 404; duplicate email and owner leave 409; oversized requests 413; wrong content type 415; rate limits 429. Unexpected failures return a generic 500 without a stack trace.

Send cookies (`credentials: include` / Axios `withCredentials: true`). Every mutation requires an exact `Origin` equal to `CLIENT_ORIGIN`. JSON bodies are limited to 100 KB. API responses are not cached. Registration/login limit: 20 requests per 15 minutes per IP; general API: 300 per 15 minutes; invitation creation/acceptance: 20 per minute shared per IP. Test harnesses override limits for bulk fixtures and separately test enforcement.

| Method and path | Input | Access |
| --- | --- | --- |
| GET /health | none | public |
| POST /auth/register | username (3–32), email, password (8+ characters, <=72 UTF-8 bytes) | public |
| POST /auth/login | email, password | public |
| GET /auth/me | none | authenticated |
| POST /auth/logout | `{}` | authenticated; revokes current session |
| GET /workspaces | page (default 1), limit (1–50, default 12), q (<=100), scope (all/owned/joined) | member's workspaces only |
| POST /workspaces | name (1–100), description (<=500, optional), defaultLanguage (optional) | authenticated |
| GET /workspaces/:id | none | member; records last access |
| PATCH /workspaces/:id | nonempty subset of name, description, defaultLanguage | owner |
| DELETE /workspaces/:id | none | owner; atomic cascade |
| GET /workspaces/:id/members | none | member; no email/password data |
| POST /workspaces/:id/leave | `{}` | editor/viewer; owner cannot leave |
| GET /workspaces/:id/invitations | none | owner; newest 100 active link metadata, no token |
| POST /workspaces/:id/invitations | role (editor/viewer), expiresInHours (1–168, default 24) | owner; returns URL once |
| DELETE /workspaces/:id/invitations/:invitationId | none | owner of matching workspace |
| POST /invitations/:token/accept | `{}` | authenticated; reusable until expiry/revocation |

Languages: javascript, python, c, cpp, java, html, css, json. No execution is implied by language selection. Unknown fields are rejected (including user IDs and roles on workspace mutation bodies).

Workspace listing returns `{ items, page, limit, matched, stats: { total, owned, joined } }`. Stats describe all accessible workspaces; matched describes the current search/filter. Items include role, memberCount, timestamps, and lastAccessedAt, ordered by recent access then modification. No fake analytics are generated.

## Socket contract available now

Socket.IO at `/socket.io`. The browser supplies the same session cookie. Handshake must have the configured Origin. Authentication verifies JWT signature/issuer/audience/expiry and the live Session row; every incoming supported event repeats that check and queries membership.

| Client event | Payload | Ack |
| --- | --- | --- |
| workspace:join | `{ workspaceId }` | `{ success: true, data: { role } }` |
| workspace:leave | `{ workspaceId }` | `{ success: true }` |

Errors use `{ success: false, error: { code, message } }`; without an ack, the server emits `workspace:error`. Event payloads reject extra fields. Limit: 60 events per minute per connection, 32 KB transport message cap. One active workspace room per socket; server-maintained `user:<id>` and `session:<id>` rooms enable disconnection after leave/logout. Session expiry disconnects the client. `workspace:leave` leaves the socket room; only the REST leave operation removes membership.

No document, chat, or execution events exist yet; attempts are rejected. Phase 3 must apply editor/owner permission checks to every document write, including Yjs sync uploads. Phase 2 room membership does not grant permission to edit.
