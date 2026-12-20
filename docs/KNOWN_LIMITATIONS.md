# Known limitations — Phase 2

- Monaco, file CRUD, Yjs convergence/persistence/cursors, chat, and remote execution are not implemented. The workspace page labels editor availability honestly.
- Unused Monaco/y-monaco bindings were removed after a fresh audit flagged Monaco's pinned sanitizer. Phase 3 must select compatible patched editor dependencies and verify integration before reintroducing them.
- Single Node process only. Socket rooms and rate counters are in memory. Distributed deployment needs a shared adapter/store and coordinated collaboration persistence.
- Local development database helper is not a production database service. Transactions require a replica set. Existing data needs an explicit index migration; schema changes do not remove stale indexes automatically.
- Workspace deletion is an atomic hard delete intended for bounded MVP workspaces. Large workspace cleanup will need quotas and staged deletion. Future document persistence must coordinate with deletion and flush/evict pending state safely.
- Owner transfer, role changes, removing another member, password reset, email verification, profile editing, and account deletion are not exposed. Editors/viewers may leave; owners delete the workspace.
- Reusable invitation links grant access to any authenticated holder until expiry/revocation. Revocation stops future joins; it does not remove already accepted members. The link is only returned once, not recoverable from its stored hash. Keep invitation URLs out of proxy access logs and analytics; no analytics are installed and referrers are disabled.
- HTTPS same-site deployment is required for production cookies. Reverse proxy configuration and deployment are not provided. Do not enable broad `trust proxy` without defining trusted hops; by default rate limits behind a proxy share that proxy's IP.
- API health currently reports process liveness, not continuous database readiness.
- Dashboard member counts use bounded per-page queries; membership list and cascade deletion do not yet have scale limits. The newest 100 active invitation records are listed; pagination there is deferred.
- Profile/session details can remain visible in another idle browser tab after logout until that tab sends a request; the server rejects the session immediately and connected sockets are disconnected.
- Full real-browser visual/accessibility and two-person manual checks remain pending. Component tests mock HTTP; server tests use real temporary MongoDB and sockets. No full app completion or deployment claim is made.
- ESLint 9 is retained for the installed React plugin's declared compatibility; it is a deprecated tooling release. Migrating to ESLint 10 requires compatible React lint tooling. The final dependency audit is recorded in TEST_REPORT.md rather than treated as a guarantee of security.
