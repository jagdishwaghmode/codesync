# Architecture

CodeSync is a two-package MERN workspace. The React/Vite client calls an Express API and an authenticated Socket.IO gateway. Monaco binds to a per-file Yjs document; the server rechecks the live session and workspace role on each event, broadcasts updates within that file's room, and debounces compact snapshots into `File.documentState`. File operations, membership changes, and snapshot writes coordinate on the workspace lock so deletion races resolve transactionally. Production requires HTTPS. Express services own authorization and business rules; Mongoose models own persistence.

```mermaid
flowchart LR
  Browser[React + Monaco + Yjs] -->|HTTPS cookie| API[Express API]
  Browser <-->|authenticated Socket.IO| Gateway[Socket gateway]
  API --> Mongo[(MongoDB)]
  Gateway --> Mongo
  API --> Provider[Remote execution provider]
```

`WorkspaceMember` is the authorization source of truth. The owner also has a membership row so REST and socket checks use one consistent role lookup. Files use stable ObjectIds and a nullable `parentId`; the compound sibling index prevents duplicate names within a folder.

## Synchronization

Each opened file maps to its own Yjs document and Socket.IO room: `document:<fileId>`. Clients exchange binary Yjs updates and state vectors, never whole-text replacements. On join, the server sends the differential update produced from the stored snapshot and client state vector; it relays only authorized editor updates. Awareness data is ephemeral and scoped to the file room. The server debounces snapshot writes and flushes pending snapshots during orderly shutdown. Yjs merges concurrent operations deterministically, so independent edits converge without one client overwriting another.

File create and rename events update all connected workspace file trees; recursive deletion removes matching tree entries and active document state. Chat messages persist over HTTP and broadcast over the authenticated workspace room. JavaScript execution, HTML/CSS preview, and JSON validation run in the browser IDE panel. Python, C, C++, and Java execution records go through a configured remote provider adapter or return a persisted disabled status when no provider is configured.

## Database review decisions (Code0 checkpoint 1)

### Ownership and membership

- Create Workspace and its owner membership in one transaction. The owner membership userId must equal Workspace.owner.
- The partial unique index permits at most one owner per workspace. It cannot guarantee an owner exists or that referenced documents exist.
- Owners cannot leave or be demoted in the MVP. Ownership transfer is outside the requested MVP; if introduced, it must update both ownership records atomically.
- The userId/workspaceId index supports listing a user's workspaces; the workspaceId/userId unique index prevents duplicate membership.
- Authorization must use server-side membership lookups for every REST and socket operation. Schemas alone do not enforce access control.

### Invitation semantics

Invitations are reusable bearer links for authenticated collaborators until revoked or expired. This matches the shareable-link requirement. Recipient binding and single-use acceptedAt/acceptedBy fields are deliberately not added; they would implement a different invitation policy.

Acceptance explicitly checks expiresAt > now and revokedAt == null, validates workspace existence, and atomically adds membership without changing an existing member's role. Unique membership handles duplicate requests. Acceptance, revocation, leave, update, and deletion all increment Workspace.coordinationVersion inside a transaction. This shared write serializes conflicting transactions rather than relying only on snapshot reads. Concurrent acceptance and deletion/acceptance tests run on an actual temporary replica set.

TTL is cleanup only: expired documents can remain in MongoDB temporarily. The workspaceId/revokedAt/expiresAt index supports workspace-scoped invitation lookup and cleanup. The existing tokenHash and expiresAt TTL indexes remain.

### File hierarchy and deletion

- Keep names case-sensitive: main.js and Main.js are distinct. Reject unsafe names at the validation/service boundary.
- Validate that a non-null parent exists in the same workspace and is a folder. Never trust client-provided workspace IDs for authorization.
- File moves are outside the initial rename-only API. If introduced, reject self-parenting and descendant cycles.
- Folder deletion must find descendants by stable IDs and remove them atomically. Serialize conflicting creates/deletes through shared parent/workspace writes; a transaction alone does not protect against every concurrent insert.
- Workspace deletion must remove members, files, invitations, messages, and executions in the same transaction. Later socket/cache integration must prevent queued snapshots and in-flight writes from resurrecting deleted data.
- For the bounded MVP, use transactional hard deletion instead of adding unused soft-delete fields. Apply workload limits before supporting large trees. Any future staged deletion must add an explicit lifecycle flag checked by all writers and an idempotent cleanup job.
- MongoDB must run as a replica set (including a local single-node replica set) or suitable sharded cluster for these transactions. Startup connects to MongoDB, verifies topology, and initializes required indexes before listening. Workspace cascade deletion and nested file hierarchy operations are implemented.

### Index scope

Message history's compound index already covers its workspace prefix, so the redundant standalone index was removed. Execution history keeps its workspace/time index; file-specific and user-specific history endpoints are not currently requested, so those additional indexes are deferred until query needs justify them. Existing databases require explicit index migration; removing a schema index does not remove a deployed MongoDB index.

References: [MongoDB partial indexes](https://www.mongodb.com/docs/manual/core/index-partial/), [TTL indexes](https://www.mongodb.com/docs/manual/core/index-ttl/).

## Core API and account modules

- `config/env.js`: validates environment without leaking values; production requires HTTPS and Secure host-only cookies.
- `config/database.js`: replica-set/sharded topology check and index initialization.
- `validators/schemas.js`: strict Zod schemas for bodies, route IDs, and pagination/search. PATCH uses no creation defaults so renames preserve other fields.
- `services/auth.service.js`: bcrypt, eight-hour JWTs with pinned HS256/issuer/audience, server-side Session rows for immediate revocation, explicit safe user views.
- `middleware/security.js`: exact-Origin checks for mutations and cookie authentication.
- `services/workspace.service.js`: authorization, transactions, list/search/counts, ownership, membership, leave, and related-record cleanup.
- `services/invitation.service.js`: random 32-byte token, SHA-256 digest storage, expiry/revocation checks, reusable role-preserving acceptance.
- `controllers` and `routes`: thin HTTP adapters, validation and route limits; disconnect stale socket sessions after logout/leave/deletion.
- `sockets/index.js`: allowed-Origin handshake, cookie authentication, per-event validation and live authorization for workspace rooms, chat, file documents, Yjs updates, and awareness.
- Client AuthContext: session loading and 401 handling, no token access/storage; protected routes preserve invitation navigation. Pages consume real API results; dialogs use native focus management and confirmation.

## File, collaboration, chat, and execution modules

- `services/file.service.js`: scoped file operations and revision-checked Yjs snapshot persistence.
- `services/message.service.js`: membership-checked workspace chat history and writes.
- `services/execution.service.js` and `execution-provider.js`: role-checked execution records and the bounded remote HTTP adapter.
- `WorkspacePage` and `CodeEditor`: file tree, Monaco/Yjs binding, chat, and Run/output UI. Client state deduplicates REST responses with socket echoes by stable IDs.

Session is an additional collection: random ID, userId, expiresAt with TTL. Expiry is enforced during reads even before the TTL worker deletes rows. WorkspaceMember.lastAccessedAt enables recent-workspace ordering. Revision writes used for concurrency intentionally do not update the workspace's visible modification timestamp.
