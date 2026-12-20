# Local setup

[Overview](../README.md) · [First project](workflow.md) · [Contributing](../CONTRIBUTING.md)

Use Node.js 26.13.0 and pnpm 11.25.0. Run these commands in PowerShell at the repository root. The client and server have separate lockfiles.

## Install

Start with a fresh checkout. For an existing installation, stop the API and back up the SQLite database, its sidecar files and the evidence directory together before applying migrations.

```powershell
pnpm --dir server install --frozen-lockfile
pnpm --dir client install --frozen-lockfile
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
pnpm --dir server db:generate
pnpm --dir server db:migrate
pnpm --dir server build
```

Run migrations once per database. If a command fails, resolve it before continuing.

## Start

Run the API in one terminal.

```powershell
pnpm --dir server start
```

Start the client in a second terminal.

```powershell
pnpm --dir client dev
```

Open [QuickTest Hub](http://127.0.0.1:5174), register a local account and create a project. Check [API health](http://127.0.0.1:4000/api/health) if the workspace does not load.

## Configuration

Keep local values in `server/.env`. The [server template](../server/.env.example) contains the variable names and development defaults.

| Variable | Local value | Purpose |
|---|---|---|
| DATABASE_URL | `file:./dev.db` | SQLite file under the Prisma directory |
| EVIDENCE_DIR | `./storage/evidence` | Private screenshot storage relative to the server |
| FRONTEND_ORIGIN | `http://127.0.0.1:5174` | Exact browser origin without a trailing slash |
| PORT | `4000` | API listener |
| NODE_ENV | `development` | Local runtime |
| AI_ENABLED | `false` | Manual testing works immediately |

Vite proxies `/api` to the local server. Use `VITE_API_URL` only if the browser needs another public API base. Never put private values in client configuration.

## Troubleshooting

| Symptom | First check |
|---|---|
| Sign-in works inconsistently | Match the browser host and port to FRONTEND_ORIGIN. Avoid switching between localhost and 127.0.0.1. |
| Prisma cannot replace a file on Windows | Stop the API, generate the client again and rebuild. |
| Server changes are missing | Rebuild before using start or use `pnpm --dir server dev` during development. |
| A test cannot run | Open the case, add an action and expected result, then save. Check the displayed eligibility guidance. |
| AI is unavailable | Continue manual work. Check the [server-side integration](architecture.md#quicktest-ai) privately. |
