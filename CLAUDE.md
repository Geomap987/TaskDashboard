# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Authoritative specification

`AGENTS.md` is the authoritative product and technical specification for this app (product name **Family Board**: a single shared family Kanban board with exactly four columns, one shared access code, SQLite persistence, and live updates). `PLAN.md` is the phased implementation plan/checklist, subordinate to `AGENTS.md`. Read both before making product or scope decisions. Key rules from them that are easy to miss:

- Do not create Git commits — leave changes uncommitted for review.
- Do not add scope beyond the MVP (no multiple boards, users, roles, archives, search, filtering, import/export, activity history, gamification, or emojis anywhere in product or docs).
- Playwright/E2E browser tests may be written or updated at any time, but must not be *run* until implementation is complete and the user explicitly approves — see `frontend/e2e/README.md` and the "Verification and E2E Approval Rule" in `PLAN.md`.
- `docs/database-schema.review.json` is a review document only; the Drizzle schema (`backend/src/database/schema.ts`) and committed migrations (`backend/drizzle/`) are the executable source of truth.

## Commands

This is an npm workspace-less monorepo with two independent packages, `backend` and `frontend`, each with its own `package.json` and lockfile. Run commands with `--prefix backend` / `--prefix frontend` from the repo root, or `cd` into the package first. On Windows PowerShell, use `npm.cmd` if `npm.ps1` is blocked by execution policy.

### Backend (`backend/`)

```
npm --prefix backend install
npm --prefix backend run dev              # tsx --watch dev server (needs INITIAL_ACCESS_CODE on first run)
npm --prefix backend run build             # tsc -p tsconfig.build.json -> dist/
npm --prefix backend run typecheck         # tsc --noEmit
npm --prefix backend test                  # vitest run
npm --prefix backend run db:generate       # drizzle-kit generate (new migration from schema.ts)
npm --prefix backend run db:migrate        # apply migrations + seed (dev, via tsx)
npm --prefix backend run access-code:rotate   # interactive, requires current code, no CLI args
npm --prefix backend run access-code:recover  # interactive, typed confirmation, no CLI args
npm --prefix backend start                 # node dist/server.js (production)
```

Run a single backend test file/case with vitest directly, e.g. `npx vitest run src/board/board-service.test.ts` or `-t "pattern"`, from `backend/`.

### Frontend (`frontend/`)

```
npm --prefix frontend install
npm --prefix frontend run dev              # Vite dev server on :5173, proxies /api to :3000
npm --prefix frontend run build             # tsc -b && vite build
npm --prefix frontend run lint              # oxlint
npm --prefix frontend test                  # vitest run (unit tests, e.g. board.test.ts, api.test.ts)
npm --prefix frontend run test:e2e          # Playwright (see approval rule above)
```

Run a single frontend unit test: `npx vitest run src/board.test.ts` from `frontend/`. Run a single E2E file/grep: see `frontend/e2e/README.md` (e.g. `npm run test:e2e -- e2e/board.spec.ts`, `--grep "pattern"`, `--project=chromium-desktop|chromium-mobile`, `--headed`, `--debug`).

### Full verification sequence

```
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
npm --prefix backend test
npm --prefix backend run typecheck
npm --prefix backend run build
```

E2E tests (`npm --prefix frontend run test:e2e`) build both packages and reset a disposable `frontend/test-results/e2e.sqlite` database, then run Playwright/Chromium against the compiled Fastify app at `http://127.0.0.1:4317` — same-origin frontend + API, exactly like production. Never run E2E against the dev database.

### Docker

```
docker build -t family-board .
docker run --rm -p 3000:3000 -v family-board-data:/data --env-file .env.docker family-board
```

Multi-stage build (`Dockerfile`): builds backend and frontend independently, then assembles a slim Node 24 Alpine runtime image containing only `backend/dist`, backend production `node_modules`, `backend/drizzle` migrations, and `frontend/dist` static assets, running as the non-root `node` user. `DATABASE_PATH` defaults to `/data/family-board.sqlite` in the image. See `docs/deployment.md` for Railway-specific variables, volume setup, and backup/restore.

## Architecture

### Runtime shape

One Fastify service (`backend/`) serves both the JSON API (`/api/*`) and, in production/Docker, the built React static assets (`frontend/dist`) from the same origin — see `createApp` in `backend/src/app.ts`. In local development the frontend runs separately under Vite (`:5173`) and proxies `/api` to the backend (`:3000`); both must be running together for `npm run dev`.

There is exactly one backend instance, one SQLite database (`better-sqlite3`, WAL mode), one shared board (a "singleton" row enforced by `CHECK (id = 1)` constraints), and one shared access code. This is a deliberate constraint, not an oversight — live updates run through an in-process `BoardEventHub`, so horizontally scaling the backend or sharing the SQLite file across instances would break both consistency and SSE fan-out. If a future requirement needs multiple instances, the spec calls for migrating to PostgreSQL rather than working around this.

### Backend structure (`backend/src/`)

- `app.ts` — builds the Fastify app: CORS/origin enforcement (same-origin required for all state-changing methods via an `onRequest` hook), auth `preHandler` hook gating everything under `/api/` except the `PUBLIC_ROUTES` allowlist (health, login, session check, logout), auth routes, static file serving + SPA fallback, and the central error handler that maps `BoardApiError` subclasses and SQLite busy errors to typed JSON error responses.
- `config.ts` — `loadConfig(env)` reads and validates all environment variables once at startup (fails fast on bad `APP_ORIGIN`, requires HTTPS origin in production, etc.). Don't read `process.env` directly elsewhere.
- `auth/` — `access-code.ts` (Argon2id hashing/verification of the single access code), `session.ts` (opaque random-token sessions stored as SHA-256 hashes in SQLite, not the raw token — see `sessionIsValid`/`createSession`/`deleteSession`), `auth-service.ts` (glues the two together for sign-in/sign-out).
- `board/` — the domain core:
  - `board-service.ts` — all board reads/writes. Every mutation goes through `mutate()`, which runs in a single SQLite `immediate` transaction, atomically bumps `boards.version` guarded by `expectedVersion` (optimistic concurrency; mismatch throws a 409 `versionConflictError`), and returns the fresh authoritative `BoardView` from `readBoard()`. Task reordering/moves use a two-phase "stage into temporary high positions, then apply final positions" dance (`stageAndApplyFinalOrder`) to avoid violating the `(columnId, position)` unique index mid-transaction, and `requireContiguous` asserts positions stay a gap-free 0..n-1 sequence per column after every mutation.
  - `board-events.ts` — `BoardEventHub`, an in-memory pub/sub of SSE subscribers keyed loosely by session token; `publish(version)` fans out the new board version to all connected browsers, `closeSession`/`closeInvalidSessions` disconnect streams on logout or session expiry (polled periodically from `app.ts`).
  - `routes.ts`, `input.ts`, `errors.ts` — HTTP layer, request parsing/validation into typed commands, and the `BoardApiError` hierarchy (`notFoundError`, `validationError`, `versionConflictError`, etc.) that `app.ts`'s error handler renders.
- `database/` — `schema.ts` (Drizzle table definitions — read this for the full data model; every table has SQL `CHECK` constraints enforcing length limits, trimming, and singleton/ordering invariants at the DB layer, not just in application code), `database.ts` (connection setup), `seed.ts`/`seed-data.ts` (one-time seeding of the four columns and family-oriented dummy tasks, only on first database creation — never reseed or restore deleted data), `backup.ts`, `integrity.ts`.
- `scripts/` — standalone CLI entry points run via `node --import tsx` (dev) or `node dist/...` (prod): `migrate.ts`, `backup-database.ts`, `verify-database.ts`, and the interactive `rotate-access-code.ts`/`recover-access-code.ts` (deliberately refuse code arguments/echoing — see `interactive-prompts.ts`).
- `domain/validation.ts` — canonical text validation shared by column names/task titles/details (NFC-normalize, trim, reject `U+0000`, enforce Unicode code-point length limits). The frontend's `board.ts` mirrors these exact limits (`TASK_TITLE_MAX_LENGTH` = 80, `TASK_DETAILS_MAX_LENGTH` = 600, `COLUMN_NAME_MAX_LENGTH` = 30) — keep both in sync if limits ever change.

### Frontend structure (`frontend/src/`)

Small and intentionally flat: `main.tsx` (entry), `App.tsx` (the entire UI — auth screen, board, dialogs, drag-and-drop, all as one component tree; there is no router or component library beyond `@dnd-kit` and `lucide-react` icons), `api.ts` (typed `fetch` wrapper, `ApiError`, SSE subscription via `EventSource`), `board.ts` (pure domain helpers/types shared conceptually with the backend — text canonicalization, drag-and-drop target resolution `getTaskMoveTarget`).

Key client-side flows in `App.tsx`:
- Auth state machine: `checking` → `signed-out` | `signed-in`, driven by `/api/auth/session` then `/api/auth/session` + board load.
- Optimistic-concurrency mutation flow: `runMutation` sends `board.version` as `expectedVersion` on every write; a `409` response triggers a silent board reload plus a user-visible "board changed elsewhere" notice instead of overwriting.
- Live updates: `subscribeToBoardEvents` opens the SSE stream; on a newer version it refetches the full board (never applies partial/optimistic patches from the stream itself), with retry/backoff and a session-status re-check on stream errors.
- Drag and drop via `@dnd-kit` (`PointerSensor`, `TouchSensor`, `KeyboardSensor`) plus a separate non-drag `Move task` control so every move is reachable without pointer/touch dragging.

### Data model invariants worth knowing before touching `board-service.ts` or `schema.ts`

- Exactly one board (`id = 1`), exactly four columns (`position` 0–3, unique per board), tasks unique-indexed on `(columnId, position)` — reordering must always go through the stage-then-apply pattern, never a direct position swap.
- `boards.version` is the optimistic-concurrency guard for the entire board, not per-row; every mutation increments it exactly once inside its transaction.
- Column names are case-insensitively unique (`COLLATE NOCASE` unique index) and this is enforced both in the DB and in application code (`columnNameComparisonKey`).
- Sessions store only a SHA-256 hash of the token server-side; the raw token lives only in the client's `HttpOnly` cookie.
