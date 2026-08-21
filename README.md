# Family Board

A small shared family task board. The backend uses Node.js 24, TypeScript,
Fastify, Drizzle, and SQLite. The React frontend signs in with one shared access
code and stores every accepted board change through the backend. The database
is preserved across restarts, and sessions are stored server-side.

## Run locally

### Windows PowerShell

Use `npm.cmd` if PowerShell reports that `npm.ps1` cannot be loaded because
running scripts is disabled.

Backend:

```powershell
npm.cmd --prefix backend install
$secureCode = Read-Host "Initial access code" -AsSecureString
$env:INITIAL_ACCESS_CODE = [Net.NetworkCredential]::new("", $secureCode).Password
npm.cmd --prefix backend run dev
```

The API is available at `http://localhost:3000`; its health endpoint is
`http://localhost:3000/api/health`.

The first backend start migrates `backend/data/family-board.sqlite` and seeds
the family board once. It also hashes `INITIAL_ACCESS_CODE` with Argon2id. The
secret is required only until that database has an access-code hash. Codes are
case-sensitive, are not automatically trimmed, and must contain 12 to 128
Unicode code points. Override the database path with `DATABASE_PATH`. To
migrate and validate without starting the HTTP server, run:

```powershell
npm.cmd --prefix backend run db:migrate
```

Frontend:

```powershell
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run dev
```

Open `http://localhost:5173` and sign in with the access code chosen on the
backend's first startup. Vite forwards `/api` requests to the backend, so both
commands must remain running during frontend development.

To check the production-style single-server setup locally, build both packages
and start Fastify:

```powershell
npm.cmd --prefix frontend run build
npm.cmd --prefix backend run build
npm.cmd --prefix backend start
```

Then open `http://localhost:3000`. Fastify serves the built React application
and the API from the same origin.

Alternatively, change into either package directory before running its npm
commands.

### macOS, Linux, or Command Prompt

```sh
npm --prefix backend install
read -rsp "Initial access code: " INITIAL_ACCESS_CODE && echo
export INITIAL_ACCESS_CODE
npm --prefix backend run dev
```

Run the frontend separately with `npm --prefix frontend run dev`.

## Access-code maintenance

Run rotation or recovery only in a trusted deployment shell. Both commands
prompt without echoing codes and reject command-line arguments. Normal rotation
requires the current code:

```sh
npm --prefix backend run access-code:rotate
```

If the current code is lost, the explicit recovery command requires a typed
confirmation before accepting a replacement:

```sh
npm --prefix backend run access-code:recover
```

Both operations invalidate every existing session. Set `DATABASE_PATH` first
when the database is not at its default location. There is intentionally no
public or in-app access-code change endpoint.

## Board API

All board routes require the session cookie. State-changing requests also
require an `Origin` header matching `APP_ORIGIN`.

- `GET /api/board` loads the ordered board and current `version`.
- `GET /api/board/events` opens the authenticated live-update stream.
- `POST /api/tasks` creates a task.
- `PATCH /api/tasks/:taskId` edits a task.
- `DELETE /api/tasks/:taskId` deletes a task.
- `POST /api/tasks/:taskId/move` moves or reorders a task.
- `PATCH /api/columns/:columnId` renames a column.

Every mutation body includes `expectedVersion`. A stale value returns `409`
and does not change the board. A move also includes `targetColumnId` and
`targetIndex`; the index refers to the destination after removing the moved
task. Successful mutations return the complete authoritative board.

The event stream sends committed board-version changes only. Open browsers
reload the authoritative board when they receive a newer version. The browser
reconnects automatically after an interruption, and the server reports its
current version on every connection so missed changes are recovered. This
in-process stream requires the documented single backend instance.

## Verify

```sh
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix backend test
npm --prefix backend run typecheck
npm --prefix backend run build
```

Playwright E2E tests must not be run until implementation is complete and the
user explicitly approves them, as described in `PLAN.md`.

## Docker

```sh
docker build -t family-board .
docker run --rm -p 3000:3000 -v family-board-data:/data --env-file .env.docker family-board
```

For local Docker use, create an uncommitted `.env.docker` containing
`NODE_ENV=development`, `DATABASE_PATH=/data/family-board.sqlite`,
`APP_ORIGIN=http://localhost:3000`, and `INITIAL_ACCESS_CODE`. Production uses
HTTPS, so `NODE_ENV=production` requires an HTTPS `APP_ORIGIN` and sends the
session cookie with the `Secure` attribute.

In Windows PowerShell, replace `npm` with `npm.cmd` in these commands.

See [Railway deployment](docs/deployment.md) for the production variables,
single-instance and volume settings, access-code maintenance, and tested backup
and restore procedures.
