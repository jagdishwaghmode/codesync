# CodeSync

A MERN workspace for pair programming, interviews, and shared development.

**Current status: completed local MVP.** CodeSync includes accounts, workspaces and invitations, file management, collaborative editing, chat, and an optional remote execution-provider adapter. Automated tests, lint, formatting, production build, and Code0 review checkpoints have passed. Manual browser checks and production deployment are tracked separately below.

## Features

- Register, sign in, manage an account, and sign out with revoked server-side sessions.
- Create, search, filter, rename, and delete workspaces; invite editors and viewers through expiring, revocable links.
- Manage nested files and folders; edit files in Monaco with Yjs collaboration, reconnect synchronization, and cursor awareness.
- View workspace members, chat, and join a six-person video call in the shared Team room beside the editor.
- Use the built-in project terminal to inspect files and run JavaScript in an isolated browser worker. Preview HTML/CSS and validate JSON locally. Python, C, C++, and Java can use an operator-configured isolated execution provider.
- Responsive landing, account, dashboard, workspace, invitation, and not-found screens.
- Professional light interface with a saved dark mode choice; the code editor follows the selected mode.

## Run on Windows

Prerequisites: Node.js **24.15+ within the 24.x LTS line**, npm, Git, and a MongoDB replica set. The included local database helper downloads a real MongoDB binary on first use; it needs internet access then. No WSL or Docker is required. Use `npm.cmd` if PowerShell blocks `npm.ps1`.

From the repository root:

```powershell
npm.cmd ci
npm.cmd run setup
```

Setup creates an ignored `server/.env` with a random JWT secret and local defaults. It never overwrites an existing file or prints its secret. Review [server/.env.example](server/.env.example) and [client/.env.example](client/.env.example).

In terminal 1 (leave running):

```powershell
npm.cmd run db:dev
```

This starts a local single-node replica set on port 27018 (separate from MongoDB's usual 27017). Data stays in ignored `server/.local-mongo/`; stop with Ctrl+C. Do not run this alongside another database using that port. This helper is for local development only. To use your own replica set or Atlas, set `MONGODB_URI` in `server/.env` and skip the helper. A standalone MongoDB instance is rejected at startup because workspace operations require transactions.

In terminal 2:

```powershell
npm.cmd run dev
```

Open **http://localhost:5173**. Use `localhost` consistently: `127.0.0.1` is a different origin. Vite proxies `/api` and `/socket.io` to the backend at port 5000. Register your own account; there are no seeded users or sample workspaces.

## Use it in the browser

1. Select **Create an account**, register, and sign in. You land on your workspace dashboard.
2. Select **New workspace**, enter a name and optional description, and choose the workspace’s default language.
3. Open the workspace. Use **New file** or **New folder** in the file panel. File creation asks for a name.
4. Open a file and edit in Monaco. Invite another account with **Invite** and share the generated link. The invitee signs in, accepts the invitation, and joins with the selected editor or viewer role.
5. Members can chat in the workspace. Editors and owners can edit files; viewers can read. File changes and document edits sync to other connected members.
6. Open the **Team room** beside the editor, select **Join call**, and allow camera/microphone access. Other members open the **same workspace** and join there. Each member can mute, turn off the camera, or leave. The call supports up to six connections; chat stays in the same panel.
7. Open a `.js` file, enter `console.log('Hello, CodeSync!')`, and select **Run**. Output appears in the **Terminal** below the editor. Type `help` there for project commands. HTML/CSS files open a restricted **Preview**; JSON files are validated. Python, C, C++, and Java require a separate isolated execution provider.
8. Use **Account** to sign out. Owners delete a workspace; editors and viewers can leave it.

Use two separate browser profiles (for example, a normal window and a private window) to try invitations, roles, live editing, and chat with different accounts.

For two logins, create the workspace only as the owner. Copy its invitation link into the second browser profile and accept it there. Two workspaces with the same name remain separate; the owner name beneath each workspace title identifies which one is open. Two ordinary windows in one browser profile share login cookies.

Separate processes are also available with `npm.cmd run dev --workspace=client` and `npm.cmd run dev --workspace=server`. Production client builds need static hosting with SPA fallback and a reverse proxy for `/api` and `/socket.io`; this repository does not yet provide a production deployment.

## Configuration

| Variable                                             | Purpose                                                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MONGODB_URI`                                        | MongoDB replica-set connection string; never commit it                                                                                                 |
| `JWT_SECRET`                                         | Random signing secret, at least 32 characters; generated by setup                                                                                      |
| `CLIENT_ORIGIN`                                      | Exact browser origin, without a trailing slash; defaults to http://localhost:5173                                                                      |
| `NODE_ENV`                                           | Production enforces HTTPS origin and Secure `__Host-` cookies                                                                                          |
| `PORT`                                               | API listen port, default 5000                                                                                                                          |
| `VITE_API_URL`                                       | Optional client API base including `/api`; defaults to `/api`                                                                                          |
| `EXECUTION_PROVIDER_URL`, `EXECUTION_PROVIDER_TOKEN` | Optional isolated runner URL and bearer token for Python, C, C++, and Java. Must be set together. Production requires HTTPS. JavaScript, HTML/CSS preview, and JSON validation work without these. |

Deploy client/API on the same site with HTTPS. Cookies are httpOnly, SameSite=Lax, host-only, and Secure in production. Cross-site hosting is not supported by this configuration. The application does not blindly trust proxy forwarding headers; rate limits use the immediate peer IP until a deployment-specific proxy policy is configured.

## Architecture and stack

React 19, Vite 7, React Router, Tailwind 4, Motion, Axios, Lucide, and React Hot Toast power the client. Node.js 24, Express 5, Mongoose 9, MongoDB, Zod, bcrypt, JWT, Helmet, and Socket.IO power the API. Vitest 5, Testing Library, Supertest, and mongodb-memory-server cover the API and client workflows. Exact resolved dependencies are in `package-lock.json`.

```mermaid
flowchart LR
  Browser[React client] -->|credentialed HTTP| API[Express routes / validators]
  API --> Services[Auth / workspace / invitation services]
  Services --> DB[(MongoDB replica set)]
  Browser -->|authenticated join / leave| Socket[Socket.IO gateway]
  Socket --> Services
```

User, Workspace, WorkspaceMember, File, Invitation, Message, Execution, and Session are separate collections. Owner membership is unique per workspace. File sibling names and user membership have compound unique indexes. Invitations store only token hashes; sessions and invitations have TTL indexes plus explicit expiry checks.

Read [architecture](docs/ARCHITECTURE.md), [API contract](docs/API.md), and [interview guide](docs/INTERVIEW_GUIDE.md).

## Verification

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
npm.cmd audit
```

Server integration tests start isolated real MongoDB instances, including a replica set; they never connect to your development database. Frontend tests use mocked HTTP responses and are labelled accordingly. [Actual results](docs/TEST_REPORT.md) and the [two-browser checklist](docs/MANUAL_TEST_CHECKLIST.md) distinguish automated checks from checks not yet performed. CI is defined in `.github/workflows/ci.yml`; a remote GitHub run is not claimed.

## Code0 development record

Code0 was used in VS Code for five development checkpoints. Its findings were checked against the code and tests before follow-up changes:

1. **Database design:** reviewed ownership, membership, invitation, and index choices. I verified the proposed indexes against the Mongoose schemas and temporary MongoDB tests; the relevant indexes and service contracts were updated.
2. **Authentication and authorization:** identified a concurrent same-cookie sign-in race. I reproduced it, changed session rotation to be atomic, and added regression tests.
3. **Collaborative editing:** identified awareness cleanup, Yjs cache, deletion, snapshot, and reconnect issues. I checked the event and persistence paths, fixed all six findings, and verified them with tests and a two-browser walkthrough.
4. **Chat and execution errors:** found that a saved chat message could disappear for its sender while disconnected. I confirmed the REST/socket behavior, appended the REST response with ID deduplication, and tested the case.
5. **Test coverage:** added focused authorization, Yjs sync/reconnect, provider failure, and API error tests. I reviewed the assertions and added disconnected-chat coverage; the full checks passed.

The [Code0 activity log](docs/CODE0_USAGE.md) records the supplied reviews, independent verification, and final outcomes. It distinguishes review feedback from code changes.

## Security and limitations

REST mutations require the exact configured Origin; Socket.IO handshakes require it as well. Unknown request fields are rejected, password hashes and session tokens are omitted from JSON, credentials use cookies, and authorization is repeated on every supported socket event. Workspace mutations use a shared transactional write to serialize membership, invitation, and deletion races. Rate limits and size limits apply. JavaScript runs in a sandboxed browser worker with a five-second limit, bounded output, and no access to the app origin or this PC's shell. The API never runs user source in its own process.

See [known limitations](docs/KNOWN_LIMITATIONS.md). The [manual browser checklist](docs/MANUAL_TEST_CHECKLIST.md) records completed checks and the few provider-dependent checks that cannot run without an execution provider.

## Screenshots, demo, and submission

Screenshots captured during local browser walkthroughs: [landing page in light mode](docs/screenshots/codesync-landing.png) and [workspace in dark mode](docs/screenshots/codesync-workspace.png). A hosted demo is not available; run the application locally using the steps above. Production deployment needs HTTPS same-site client/API hosting and a MongoDB replica set. An execution provider is needed only for Python, C, C++, and Java.

## Credits

Built on the open-source libraries listed above and in the package manifests. Their respective licenses apply. Code0 is the Frigga assessment development assistant; the activity log reports supplied, verifiable usage.
