# Two-browser manual checklist — pending

Use a normal browser and a private window (separate cookie stores), with the local API and replica set running. These are instructions, not claimed results.

- [ ] Register account A and account B; verify duplicate email and invalid credentials show errors.
- [ ] As A, create a workspace with a description and Python language; refresh and sign out/in to verify it persists.
- [ ] Rename it; verify the description/language stay unchanged.
- [ ] Open its direct URL as B before joining; verify access is denied.
- [ ] As A, generate an editor invitation. Open it as signed-out B; sign in and confirm the invitation destination survives login. Click Accept.
- [ ] Verify B sees the joined workspace and both members. B should not see owner management buttons. Confirm direct API mutation attempts return 403.
- [ ] Repeat using a viewer invitation with a third account if available; no file editing is available yet for any role.
- [ ] Revoke a link as A; opening/accepting it from a new account must fail. Test an expired link too.
- [ ] Leave as B; direct workspace access must fail. A cannot leave an owned workspace.
- [ ] As A, cancel the delete confirmation and verify the workspace remains, then confirm deletion and verify it disappears for both accounts.
- [ ] Verify account pages and forms at narrow/mobile and desktop sizes, keyboard-only navigation, dialog focus/Escape, and reduced-motion preference.
- [ ] Sign out; reload a protected URL and verify login is required.

Concurrent document edits, cursor presence, reconnection, chat, and remote execution will be added to this checklist when their implementations exist.
