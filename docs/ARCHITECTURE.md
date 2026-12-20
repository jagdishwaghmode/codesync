# Architecture

CodeSync is a two-package MERN workspace. The React/Vite client calls an Express API over HTTPS and creates authenticated Socket.IO connections for live workspace collaboration. Express services own authorization and business rules; Mongoose models own persistence. A future `collaboration` service will apply Yjs binary updates to each file's CRDT document and periodically store a compact Yjs snapshot in `File.documentState`.

```mermaid
flowchart LR
  Browser[React + Monaco + Yjs] -->|HTTPS cookie| API[Express API]
  Browser <-->|authenticated Socket.IO| Gateway[Socket gateway]
  API --> Mongo[(MongoDB)]
  Gateway --> Mongo
  API --> Provider[Remote execution provider]
```

`WorkspaceMember` is the authorization source of truth. The owner also has a membership row so REST and socket checks use one consistent role lookup. Files use stable ObjectIds and a nullable `parentId`; the compound sibling index prevents duplicate names within a folder.

## Synchronization plan

Each opened file maps to its own Yjs document and Socket.IO room: `document:<fileId>`. Clients exchange binary Yjs updates and state vectors, never whole-text replacements. On join, the server sends the differential update produced from the stored snapshot and client state vector; it relays only authorized editor updates. Awareness data is ephemeral and scoped to the file room. The server debounces snapshot writes and flushes pending snapshots during orderly shutdown. Yjs merges concurrent operations deterministically, so independent edits converge without one client overwriting another.
