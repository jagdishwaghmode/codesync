# Known limitations — current MVP

- Chat is implemented. Remote execution requires an operator-configured HTTPS provider; without one, Run records a disabled execution and runs nothing.
- The production client bundle currently includes a large Monaco/application chunk (about 3.1 MB before gzip); code splitting is a follow-up optimization.
- Single Node process only. Socket rooms, active Yjs documents, and rate counters are in memory. Idle document entries are flushed and evicted; distributed deployment still needs a shared Socket.IO adapter/store and coordinated collaboration persistence.
- Video calls use browser WebRTC with a public STUN server and a six-connection room limit. Some restrictive networks need an operator-configured TURN relay; none is bundled. Camera and microphone access requires browser permission and localhost or HTTPS.
- Local development database helper is not a production database service. Transactions require a replica set. Existing data needs an explicit index migration; schema changes do not remove stale indexes automatically.
- Workspace deletion is an atomic hard delete intended for bounded MVP workspaces. Large workspace cleanup will need quotas and staged deletion. Document snapshots are debounced and revision checked before storing in MongoDB.
- Owner transfer, role changes, removing another member, password reset, email verification, profile editing, and account deletion are not exposed. Editors/viewers may leave; owners delete the workspace.
- Reusable invitation links grant access to any authenticated holder until expiry/revocation. Revocation stops future joins; it does not remove already accepted members. The link is only returned once, not recoverable from its stored hash. Keep invitation URLs out of proxy access logs and analytics; no analytics are installed and referrers are disabled.
- HTTPS same-site deployment is required for production cookies. Reverse proxy configuration and deployment are not provided. Do not enable broad `trust proxy` without defining trusted hops; by default rate limits behind a proxy share that proxy's IP.
- API health currently reports process liveness, not continuous database readiness.
- Dashboard member counts use bounded per-page queries; membership list and cascade deletion do not yet have scale limits. The newest 100 active invitation records are listed; pagination there is deferred.
- Profile/session details can remain visible in another idle browser tab after logout until that tab sends a request; the server rejects the session immediately and connected sockets are disconnected.
- A two-browser local walkthrough and workspace visual review are recorded in `MANUAL_TEST_CHECKLIST.md`. A full reduced-motion, keyboard, and screen-reader accessibility audit remains pending. Component tests mock HTTP; server tests use real temporary MongoDB and sockets. Production deployment is not configured.
- ESLint 9 is retained for the installed React plugin's declared compatibility; it is a deprecated tooling release. Migrating to ESLint 10 requires compatible React lint tooling. The final dependency audit is recorded in TEST_REPORT.md rather than treated as a guarantee of security.
