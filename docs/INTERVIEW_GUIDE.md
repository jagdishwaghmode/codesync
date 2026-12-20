# Understanding CodeSync — implemented through Phase 2

## Why MERN?

The assessment requires MongoDB, Express, React, and Node. JavaScript across the client and server reduces context switching. MongoDB stores separate users, memberships, and workspaces; transactions keep related changes consistent. A single API process is simpler to operate for this MVP than microservices.

## Request lifecycle

A form calls Axios in `client/src/services/api.js`. The browser includes its httpOnly cookie automatically. In development Vite forwards `/api` to Express. `app.js` applies origin protection, size limits, rate limits, and cookie parsing. `routes/api.js` selects validation and authentication middleware; small controllers call services; services query Mongoose and return explicit safe response fields. Central error handling returns consistent JSON.

## Authentication

`auth.service.js` hashes passwords with bcrypt (12 rounds outside tests). Passwords are limited to 72 UTF-8 bytes because bcrypt otherwise truncates longer input. Email is normalized; a unique database index prevents concurrent duplicates.

Login compares the password, creates a Session row, and signs an eight-hour JWT with a random session ID. JWT verification pins HS256, issuer, and audience, then checks that Session and User still exist and the session has not expired. The cookie is httpOnly so client JavaScript does not read it; HTTPS production adds Secure and the `__Host-` prefix. HttpOnly does not prevent CSRF, so every mutation also requires the exact configured Origin.

Logout removes the session only when its observed token version still matches and expires the cookie. A previously copied JWT no longer works because its session/version is no longer present. Active sockets for that session are disconnected. Repeated sign-in from a browser rotates the session row using a new version. Replacing one MongoDB document is atomic; if two requests using the same old cookie race, only the last version remains valid. A stale logout cannot delete that newer version. Separate browser/device sessions remain independent. No tokens are stored in browser localStorage.

## Authorization and database relationships

Authentication answers who the person is. `authorizeWorkspace` answers whether they belong to this workspace and whether their role permits the operation. Owners manage workspaces and links; editor/viewer distinctions for file writes arrive in Phase 3. Unknown/private workspace IDs return 404 to outsiders.

Workspace.owner and the owner membership must agree. Creation writes both atomically; a partial unique index prevents two owners but cannot create a missing owner. Membership uniqueness prevents a user joining twice. Invitations store a hash of a random token and a role; accepting preserves existing roles instead of upgrading a viewer or demoting an owner.

`lockWorkspace` increments coordinationVersion within each mutation transaction. Concurrent acceptance, revocation, leave, and deletion contend on the same workspace row; MongoDB aborts conflicting transactions and the driver retries. Without a shared write, transactions reading different records could each succeed based on stale assumptions. No parallel operations run on a transaction session.

TTL indexes clean up sessions/invitations eventually, so live expiry checks are still essential. Mongoose references are not foreign-key constraints; services must enforce workspace existence and permissions. Deletion removes related records in one transaction. Future file services must additionally validate folder/workspace ancestry and safe names.

## HTTP and Socket.IO

HTTP handles discrete durable actions such as creating a workspace. Sockets keep a persistent connection for later live collaboration. Current sockets only implement authorized workspace join/leave. Rooms group connections; they do not automatically authorize users. Handshake authentication alone is insufficient because a user may log out or leave afterward, so every supported event revalidates the session and membership.

## Collaboration and execution (planned, not implemented)

Yjs is a CRDT library: it merges operations using stable identities so concurrent edits converge. Monaco will bind to one Yjs document per file. Clients will exchange state vectors and missing binary updates on reconnection. Awareness carries transient remote cursors, separate from durable document snapshots. Phase 3 will implement and test this protocol, authorization, and flushing of pending snapshots. Do not claim these work today.

Execution will use a replaceable remote Judge0 adapter with time, size, and rate limits. User code must never run in the API process or a local shell. Credentials and provider errors must stay behind the API. Until implemented/configured, no results are simulated in the UI.

## Tests and trade-offs

Supertest calls the real Express app against isolated temporary MongoDB; replica-set tests exercise transactions. Socket.IO clients check actual connections and events. React Testing Library checks forms/routes/dashboard behavior with mocked HTTP responses. The test bcrypt cost is lower for speed; production remains 12 rounds. Tests deliberately override fixture rate limits and separately verify the limiter. See TEST_REPORT.md for actual results.

The local development database helper retains data but is not production infrastructure. A single process, same-site cookies, bounded pagination, and no role-transfer UI keep the scope manageable. Future requirements include document synchronization, scale limits, real-browser checks, and deployment decisions.

## Likely interview questions

- **Why use a session table if JWTs are signed?** A signed token stays valid until expiry; the table makes logout/revocation immediate.
- **Why not rely on a hidden Invite button?** A caller can invoke HTTP directly, so the server must enforce the role on every request.
- **Why store invitation hashes?** A database read should not reveal usable invitation URLs. Tokens are random, and hashes support lookup without storing the bearer secret.
- **Why a replica set?** Workspace creation/deletion and acceptance span multiple documents and need transactions.
- **Can a viewer become an editor by accepting a different link?** No. Acceptance only inserts missing membership and preserves existing roles.
- **What did Code0 contribute?** The supplied database review led to indexes and transaction design decisions. Only Activity 1 has supplied feedback so far; Phase 2 review is pending. See CODE0_USAGE.md rather than inventing activities.
