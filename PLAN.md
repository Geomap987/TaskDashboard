# Family Board Backend and Persistence Plan

## Authority and Scope

- `AGENTS.md` is the authoritative product and technical specification. If this plan conflicts with it, follow `AGENTS.md` and update this plan before continuing.
- Keep the product focused on one shared family task board. Do not add multiple boards, individual user accounts, roles, activity history, import/export, archives, search, or filtering.
- Preserve the existing family-friendly board structure, language, color palette, responsive behavior, drag and drop, and accessible **Move Task** alternative.
- The temporary page containing **"Black cat is sleeping on the couch"** is scaffolding only. It must be removed when the real frontend is served by the backend.
- A JSON representation of the proposed database schema is a review document only. Drizzle TypeScript schemas and committed migrations are the executable source of truth.
- Do not create Git commits. Leave all changes uncommitted for review.

## Verification and E2E Approval Rule

- During implementation, unit tests, backend integration tests, linting, type checking, production builds, and non-browser smoke checks may be run as relevant.
- Playwright and all other end-to-end browser tests may be written or updated, but must not be run until all planned implementation work is finished and the user explicitly approves the E2E run.
- Once implementation is complete, stop and request approval before running E2E tests.
- After approval, run the complete E2E suite, fix every defect found, and rerun affected checks until they pass.

## Phase 0 - Plan Review and Approval

### Work

- [x] Confirm that `AGENTS.md` takes precedence over this plan.
- [x] Confirm that the plan should be reorganized and expanded.
- [x] Confirm that the black-cat page is temporary scaffolding.
- [x] Confirm that JSON database documentation is for review while Drizzle schemas and migrations are authoritative.
- [x] Confirm that E2E tests require explicit approval after implementation is finished.
- [x] Correct unclear wording, encoding problems, and typographical errors in this plan.
- [x] Obtain explicit approval of this revised plan before beginning implementation.

### Success Criteria

- The plan is consistent with `AGENTS.md`.
- Scope, sequencing, approval gates, and verification expectations are unambiguous.
- The user has explicitly approved implementation to begin.

## Phase 1 - Backend and Docker Scaffolding

### Work

- [x] Create the Node.js 24, TypeScript, and Fastify backend structure.
- [x] Add minimal scripts for development, type checking, testing, building, database migrations, and production startup.
- [x] Add typed environment configuration with startup validation and safe defaults for local development.
- [x] Configure structured logging, consistent error responses, and conservative request-body limits.
- [x] Add a lightweight health endpoint suitable for Docker and Railway health checks.
- [x] Add an initial multi-stage Docker setup that can build the application and run the Fastify server as a non-root user.
- [x] Temporarily serve the black-cat scaffolding page and verify that the API and static response can be reached from the same server.
- [x] Document only the essential local setup and commands.

### Verification

- [x] Run backend unit tests and type checking.
- [x] Run a production build.
- [x] Run a non-browser health and startup smoke check.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- The backend starts predictably on the configured host and port.
- The health endpoint reports readiness without exposing secrets or internal details.
- The Docker image builds and starts using Node.js 24.
- The scaffolding page and API are served by the same Fastify process.

## Phase 2 - Database Design, Review, and Implementation

### Work

- [x] Design the minimal SQLite data model required by `AGENTS.md`, covering the single board, exactly four ordered columns, ordered tasks, board versioning, the shared access-code hash, and server-side sessions.
- [x] Define primary keys, foreign keys, uniqueness rules, ordering fields, timestamps where genuinely useful, and constraints that preserve a valid single-board state.
- [x] Document the proposed schema in a concise JSON review artifact.
- [x] Document migration, seed, persistence, backup, and restore behavior.
- [x] Present the database design for user review and obtain explicit schema approval before implementing it.
- [x] Implement the approved schema with Drizzle TypeScript definitions.
- [x] Create committed Drizzle migrations; do not rely on runtime schema synchronization.
- [x] Run migrations automatically and safely during startup.
- [x] Seed the family-friendly dummy board only when the database is created for the first time.
- [x] Ensure later restarts and deployments never reset existing board data to sample data.
- [x] Configure SQLite pragmas appropriate for integrity and a small single-instance deployment, including foreign-key enforcement and a bounded busy timeout.

### Verification

- [x] Test migration from an empty database.
- [x] Test first-run seeding.
- [x] Test that a second startup preserves edits and does not seed again.
- [x] Test relevant database constraints and transaction rollback behavior.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- The user has approved the documented database design.
- Drizzle schemas and migrations accurately implement the approved design.
- A fresh database receives one board with four family-friendly columns and dummy tasks exactly once.
- Data remains intact across application restarts.

## Phase 3 - Shared Access-Code Authentication and Security

### Work

- [x] Read the initial shared access code from a deployment secret; never commit or log it.
- [x] Hash the access code with Argon2id and store only its hash in SQLite.
- [x] Create an opaque, high-entropy server-side session after successful sign-in.
- [x] Store only the opaque session identifier in a `Secure`, `HttpOnly`, `SameSite` cookie with an appropriate lifetime.
- [x] Add sign-in, session-status, and sign-out endpoints.
- [x] Protect the board page and make authentication the default for all non-public routes, including the board API and live-update stream added in later phases.
- [x] Add rate limiting for failed access-code attempts without leaking whether a particular code is close or valid.
- [x] Apply same-origin/CORS restrictions and CSRF protection appropriate to cookie-authenticated requests.
- [x] Provide a documented interactive server-side command for rotating the shared access code.
- [x] Require the current access code during rotation, unless a separately documented deployment-recovery procedure is intentionally invoked.
- [x] Invalidate all existing sessions when the code is rotated.
- [x] Do not add an in-app **Change access code** screen.

### Verification

- [x] Add backend integration tests for successful and failed sign-in, protected endpoints, sign-out, cookie attributes, rate limiting, session expiry, and session invalidation after rotation.
- [x] Confirm secrets, raw codes, hashes, and session identifiers are absent from logs and error responses.
- [x] Run backend tests, type checking, the production build, dependency audits, and a compiled-server HTTP smoke check.
- [x] Confirm that first startup initializes the access code and a later startup against the same database no longer requires the initialization secret.
- [x] Confirm that rotation and recovery commands reject command-line arguments.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- A visitor cannot view or modify the board without the shared access code.
- Authenticated family members share access without individual accounts.
- The access code can be rotated securely outside the public UI.
- Existing sessions stop working after rotation.

## Phase 4 - Board API, Validation, and Persistence

### Work

- [x] Implement the minimal REST endpoints needed to load the board and create, edit, delete, rename, and move tasks and columns as specified in `AGENTS.md`.
- [x] Mirror frontend title/detail limits and column-name rules on the server.
- [x] Reject empty or duplicate column names and invalid task titles.
- [x] Use Drizzle parameter binding for all database queries; do not construct SQL from user input.
- [x] Treat all user-provided text as plain text and never render it as HTML.
- [x] Make task moves, deletions, and ordering updates transactional.
- [x] Include the board version in reads and writes so stale mutations can be detected.
- [x] Return a clear conflict response when a client writes against an outdated board version.
- [x] Return safe validation and server errors without exposing stack traces, SQL, file paths, or secrets.

### Verification

- [x] Add backend integration tests for every read and mutation endpoint.
- [x] Cover title/detail limits, duplicate names, invalid IDs, stale versions, ordering, deletion behavior at the API boundary, and unauthorized access.
- [x] Test representative injection strings as ordinary text and confirm they cannot alter queries or schema.
- [x] Test that failed multi-step mutations roll back completely.
- [x] Run backend tests, type checking, the production build, dependency audits, and a compiled-server authenticated API smoke check.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- Every existing board operation has a secure, validated, persistent API equivalent.
- Invalid or stale writes cannot corrupt board state.
- Refreshing or restarting the application preserves accepted changes.

## Phase 5 - Production Frontend Integration

### Work

- [x] Build the React frontend for production and serve it from Fastify so the UI, API, authentication, and future SSE endpoint share one origin.
- [x] Remove the black-cat scaffolding page.
- [x] Add a simple shared access-code sign-in screen and a sign-out control.
- [x] Replace in-memory reset-on-refresh behavior with API-backed board loading and mutations.
- [x] Preserve the current four-column family-board UI, child-friendly language, existing palette, responsive layout, drag and drop, and accessible **Move Task** control.
- [x] Keep optimistic UI behavior only where failure and conflict recovery remain clear and reliable.
- [x] Show concise user-facing states for loading, validation errors, lost sessions, network failures, and version conflicts.
- [x] Ensure task and column text remains plain text throughout the UI.
- [x] Update frontend unit and integration tests where useful.
- [x] Write or update the required Playwright scenarios, but do not execute them yet.

### Verification

- [x] Run relevant non-E2E frontend tests, linting, type checking, and the production build.
- [x] Review the built asset routing and API fallback behavior with non-browser checks.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- The real React application is served by Fastify in production mode.
- Authentication and every board operation use the persistent backend.
- Existing family-friendly behavior and accessibility are preserved.
- No temporary scaffolding remains.

## Phase 6 - Live Updates and Conflict Recovery

### Work

- [x] Add an authenticated Server-Sent Events endpoint for board updates.
- [x] Publish an update only after a database transaction commits successfully.
- [x] Include board version information so clients can ignore duplicate events and detect missed changes.
- [x] Make other open browsers refresh board state when a task or column changes.
- [x] Add reconnect behavior for temporary connection loss.
- [x] Reload authoritative board state after reconnect, a detected version gap, or a conflict.
- [x] Ensure sign-out, session expiry, application restart, and access-code rotation close or invalidate live streams correctly.
- [x] Keep the deployment limited to one application instance, as required for the SQLite and in-process SSE design.

### Verification

- [x] Add backend integration tests for SSE authentication, event publication, event ordering, reconnect support, and invalidated sessions.
- [x] Prepare a two-browser-context Playwright scenario for live updates, but do not execute it yet.
- [x] Do not run Playwright or any E2E browser tests.

### Success Criteria

- A committed change in one browser appears in another open authenticated browser without manual refresh.
- Temporary disconnects recover to authoritative server state.
- Failed or rolled-back writes never produce live-update events.

## Phase 7 - Production Docker and Railway Deployment Readiness

### Work

- [ ] Finalize a small multi-stage Docker image containing the built frontend, backend, and production dependencies.
- [ ] Run the production process as a non-root user and expose only the required port.
- [ ] Store SQLite data under the mounted `/data` volume and run migrations before accepting traffic.
- [ ] Configure Railway for one instance, a persistent volume, HTTPS, health checks, restart behavior, and no sleeping when that could risk availability or local SQLite assumptions.
- [ ] Document required secrets and environment variables without including secret values.
- [ ] Document backup and restore procedures for the SQLite database and verify them against a disposable copy.
- [ ] Document the interactive access-code rotation command for Railway shell use.
- [ ] Explain expected interruption during deployment or restart and the single-instance limitation.
- [ ] Note PostgreSQL as the future migration path only if multi-instance scaling becomes necessary; do not implement it now.

### Verification

- [ ] Build and run the final Docker image locally.
- [ ] Verify health, sign-in, API access, migrations, and persistence across container replacement using a dedicated test volume.
- [ ] Check image configuration for non-root execution and absence of development-only files or secrets.
- [ ] Do not run Playwright or any E2E browser tests.

### Success Criteria

- The same image can run locally and on Railway.
- Board data survives container replacement when `/data` is mounted persistently.
- Deployment, secret configuration, code rotation, backup, and restore steps are documented and repeatable.

## Phase 8 - Final Verification and Handoff

### Work Before E2E Approval

- [ ] Confirm that Phases 1-7 and their non-E2E checks are complete.
- [ ] Review the prepared Playwright coverage against every relevant requirement in `AGENTS.md`.
- [ ] Confirm that tests cover sign-in, rejected sign-in, sign-out, initial seeded data, task creation, validation, editing, confirmed deletion, canceled deletion, inline column renaming, duplicate-name rejection, drag and drop, the **Move Task** control, persistence after refresh, and live updates between browsers.
- [ ] Confirm that desktop and representative mobile viewports are included.
- [ ] Stop and request the user's explicit approval to run E2E tests.

### Work After E2E Approval

- [ ] Run the complete Playwright suite in Chromium only after explicit approval.
- [ ] Fix every discovered defect and rerun affected checks until all pass.
- [ ] Run final linting, type checking, unit tests, backend integration tests, and production builds.
- [ ] Manually verify the production application at desktop and representative mobile viewport sizes.
- [ ] Start the development or production server requested for handoff and leave it running.
- [ ] Report the local URL, verification results, deployment limitations, and any remaining operational notes.

### Success Criteria

- Every applicable requirement in `AGENTS.md` is implemented.
- All approved automated checks pass.
- Desktop and mobile behavior have been manually checked.
- No known defects remain.
- The application is left running at a clearly reported local URL for user review.
