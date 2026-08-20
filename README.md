# Family Board

A small shared family task board. The backend uses Node.js 24, TypeScript,
Fastify, Drizzle, and SQLite. It now creates and preserves the database, while
the existing frontend still keeps board data in memory until API integration.
Authentication is added in a later phase of `PLAN.md`.

## Run locally

### Windows PowerShell

Use `npm.cmd` if PowerShell reports that `npm.ps1` cannot be loaded because
running scripts is disabled.

Backend:

```powershell
npm.cmd --prefix backend install
npm.cmd --prefix backend run dev
```

The server is available at `http://localhost:3000`; its health endpoint is
`http://localhost:3000/api/health`.

The first backend start migrates `backend/data/family-board.sqlite` and seeds
the family board once. Override the path with `DATABASE_PATH`. To migrate and
validate without starting the HTTP server, run:

```powershell
npm.cmd --prefix backend run db:migrate
```

Frontend:

```powershell
npm.cmd --prefix frontend install
npm.cmd --prefix frontend run dev
```

Alternatively, change into either package directory before running its npm
commands.

### macOS, Linux, or Command Prompt

```sh
npm --prefix backend install
npm --prefix backend run dev
```

Run the frontend separately with `npm --prefix frontend run dev`.

## Verify

```sh
npm --prefix backend test
npm --prefix backend run typecheck
npm --prefix backend run build
```

Playwright E2E tests must not be run until implementation is complete and the
user explicitly approves them, as described in `PLAN.md`.

## Docker

```sh
docker build -t family-board .
docker run --rm -p 3000:3000 -v family-board-data:/data family-board
```

In Windows PowerShell, replace `npm` with `npm.cmd` in these commands.
