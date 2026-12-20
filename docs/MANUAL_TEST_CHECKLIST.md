# Browser walkthrough

Local two-browser walkthrough completed on 2026-12-21 using isolated QA accounts and a temporary local MongoDB-backed API. QA accounts, sessions, and workspaces were deleted after the walkthrough. Screenshots: [landing page](screenshots/codesync-landing.png) and [workspace](screenshots/codesync-workspace.png).

## Verified in the browser

- [x] Register separate owner and editor accounts; duplicate registration and invalid credentials show errors.
- [x] Create a Python workspace with a description, refresh, rename it, and confirm language and description persist.
- [x] Open the workspace directly as a nonmember and confirm access is denied.
- [x] Create and accept an editor invitation; confirm both members and editor controls appear.
- [x] Create a file while the other member is in the workspace; confirm its file tree updates live.
- [x] Send a chat message between two browser sessions.
- [x] Disconnect the sender's socket while keeping REST available; send a message and confirm it appears once for the sender. This also has a client regression test.
- [x] Create and revoke a viewer invitation; confirm its acceptance fails. Create a fresh viewer invitation and confirm the viewer role hides settings, invite, file creation, and Run controls.
- [x] Leave as a viewer and confirm workspace access is denied afterward.
- [x] Cancel owner deletion and confirm the workspace remains; confirm deletion and verify it is removed.
- [x] Sign out and confirm a protected workspace URL redirects to login.
- [x] Check a 390px viewport and desktop viewport; neither had horizontal overflow. Open a dialog, confirm focus is inside it, and close it with Escape.
- [x] Capture and inspect the workspace screenshot.
- [x] Two-browser Monaco/Yjs edit and reconnect walkthrough was completed during Phase 3; server integration tests also cover concurrent updates, persistence, and reconnect synchronization.

## Covered by automated tests or still pending

- Invitation expiry, viewer API mutation denial, and owner leave restrictions are covered by server integration tests. A manual expired-link browser run was not repeated.
- The disabled execution result is covered by server tests. A live provider run cannot be tested until an execution provider is configured.
- Reduced-motion behavior and a full keyboard/screen-reader accessibility audit have not been completed.
- The GitHub Actions workflow has not run remotely because no GitHub repository has been connected.
