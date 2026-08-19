# TaskDashboard

## Product Goal

Build an MVP of a single-board family task web app that children and adults can use together.

The product must remain deliberately small in scope. Its priority is a warm, welcoming, child-friendly experience built around a few reliable features without feeling childish or cluttered.

## MVP Requirements

- Display exactly one Kanban board.
- Display exactly four columns, initially named `To Do`, `Doing`, `Check Together`, and `Done`.
- Allow each column to be renamed inline.
- Do not allow empty or duplicate column names.
- Populate a newly created database with sensible family tasks written in clear, age-appropriate language.
- Allow a task to be added to any column.
- Allow an existing task's title and details to be edited.
- Allow a task to be deleted only after the user confirms the action.
- Allow tasks to be moved between columns with drag and drop.
- Ensure drag and drop works on mobile touch devices as well as desktop devices.
- Also provide a simple `Move task` control so dragging is not the only way to move a task.
- Give each task only a title and details field.
- Require the task title and enforce a reasonable length limit. Choose a limit that keeps titles useful and the interface tidy, document it in the code, and apply it consistently.
- Keep task details optional and apply a reasonable length limit.

Do not add archives, search, filtering, multiple boards, multiple users, activity history, importing, exporting, or other features outside this scope.

## Persistence

- Persist all board changes through the backend in SQLite.
- Seed the dummy columns and tasks only when the database is created for the first time.
- Never automatically restore or reset the sample data after initialization.
- Do not use `localStorage` or cookies for board data. Cookies may be used only for authentication sessions.
- Use versioned database migrations.
- Keep the SQLite database file on a durable volume and include it in regular backups.

## Backend and API

- Implement a small Node.js 24 LTS backend in TypeScript in the `backend` subdirectory.
- Use Fastify for the HTTP server and Drizzle ORM for SQLite access and migrations.
- Expose a simple REST API for loading the board and creating, editing, deleting, and moving tasks and renaming columns.
- Validate all input on the server and apply the same title, details, and column-name limits as the frontend.
- Keep task moves and other multi-row ordering changes transactional.
- Maintain a board version to detect conflicting simultaneous changes instead of silently overwriting them.
- Use Server-Sent Events to send committed board changes to all authenticated browsers in real time.
- Ensure clients reconnect and reload the current board after an interrupted live-update connection.
- Run only one backend instance while using SQLite. Do not mount one SQLite database from multiple application instances or over a network filesystem.

## Access and Security

- Protect the entire application with one shared access code. Do not add usernames, registration, multiple users, or user-management features.
- Receive the initial access code from a deployment secret and store only an Argon2id hash in the database.
- Use opaque, server-side sessions and `HttpOnly`, `Secure`, and `SameSite` cookies with a finite expiration.
- Require authentication for every board API endpoint and the live-update stream.
- Do not provide a public or in-app access-code change endpoint.
- Provide an interactive maintenance command for rotating or recovering the access code through an authenticated deployment shell. It must not accept the code as a command-line argument or log it.
- Invalidate all existing sessions whenever the access code changes.
- Rate-limit authentication attempts and use generic authentication errors.
- Protect state-changing requests against CSRF and restrict cross-origin access.
- Use parameterized database queries. Never build SQL by concatenating user input.
- Set request-size limits, avoid exposing stack traces or database errors, and run the application with the least privileges it needs.
- Render task and column text as text only. Do not interpret user content as HTML.

## User Experience

- Use the user-facing product name `Family Board`.
- Use family-oriented language throughout the interface. Prefer `task` over `card` and avoid project-management terms such as backlog, workspace, metrics, and review.
- Use `Our family tasks` as the page label, `What are we doing today?` as the main heading, and `See what needs doing and help each other finish.` as the supporting text.
- Use familiar action labels such as `Add task`, `Edit task`, `Move task`, `Keep task`, and `Delete task` instead of relying on icon-only controls.
- Make the interface warm, calm, and friendly to children while remaining useful and visually appealing to adults.
- Optimize the primary experience for desktop while keeping the app fully usable on mobile devices.
- Use clear, simple language, readable type, generous spacing, and large controls. Aim for touch targets of at least 44 by 44 CSS pixels for primary controls.
- Keep drag and drop usable with mouse, keyboard, and touch, and provide the `Move task` control as an accessible alternative.
- Use short status feedback such as `Moved to Done` after important actions.
- Pair column colors with visible text labels and simple line icons so meaning never depends on color alone.
- Prefer restrained rounded shapes and subtle feedback over dense controls or decorative complexity.
- Do not add points, leaderboards, confetti, noisy animation, or other gamification.
- Do not use emojis anywhere in the product or repository documentation.

## Color Palette

- Warm cream: `#fffaf3` for the page background.
- White: `#ffffff` for task cards and primary surfaces.
- Deep forest: `#19352d` for headings and primary text.
- Primary green: `#166534` for primary actions and important controls.
- Supporting gray: `#5f6b66` for secondary text and labels.
- To Do orange: `#c2410c` for the `To Do` column accent.
- Doing blue: `#2563eb` for the `Doing` column accent.
- Check Together purple: `#7c3aed` for the `Check Together` column accent.
- Done green: `#15803d` for the `Done` column accent.

Use column colors for accents, icons, and borders rather than large saturated backgrounds. Keep text contrast at least 4.5:1 and interactive-control contrast at least 3:1 against adjacent colors.

## Technical Requirements

- Implement the application as a modern, client-rendered React app.
- Create the React application in the `frontend` subdirectory.
- Use Vite for the React development and build setup.
- In production, serve the built React application and API from the same Node.js service and origin.
- Use npm for dependency management.
- Use current stable versions of libraries at implementation time and pin the resolved versions in `package-lock.json`.
- Prefer popular, actively maintained libraries when a library provides clear value.
- Keep dependencies to the minimum needed for the MVP.
- Use idiomatic React patterns current at implementation time.
- Include an appropriate `.gitignore`.

## Deployment

- Package the production application as one Docker image using a multi-stage build.
- Use Railway as the initial deployment target.
- Mount one Railway persistent volume at `/data` and store the SQLite database under that directory.
- Run migrations and first-database seeding during application startup, when the persistent volume is available.
- Use exactly one service instance and keep serverless sleeping disabled so live updates remain connected.
- Configure a health-check endpoint, automatic HTTPS, deployment secrets, resource limits, and scheduled volume backups.
- Expect a brief interruption during volume-backed deployments; live-update clients must reconnect automatically.
- If a future host cannot provide durable local storage or the app requires multiple backend instances, migrate to PostgreSQL instead of sharing the SQLite file across instances.

## Implementation Principles

- Keep the implementation simple and easy to understand.
- Never over-engineer.
- Avoid speculative abstractions and unnecessary defensive programming.
- Do not implement features that are not listed in the MVP requirements.
- Keep the README concise and limited to essential setup, commands, and project context.
- Do not create Git commits. Leave all changes uncommitted for review.

## Planning and Verification

Before implementation, write a phased plan with explicit success criteria for each phase. The plan must cover:

1. Backend scaffolding, database migrations, and one-time seed data.
2. Access-code authentication and security controls.
3. Board API integration, persistence, and live updates.
4. Docker and Railway deployment configuration.
5. Automated testing.
6. Final verification and handoff.

Check off each phase only after its success criteria have been met.

## Testing Requirements

- Test all specified user-visible behavior; no numeric coverage target is required.
- Use Playwright with Chromium for end-to-end and integration testing.
- Cover the four initial columns and family-oriented dummy data, task creation, validation, editing, confirmed deletion, canceled deletion, inline column renaming, duplicate-name rejection, drag and drop between columns, the alternative `Move task` control, and persistence across refreshes.
- Cover access-code login, rejection of unauthenticated requests, logout, session expiration, access-code rotation, and session invalidation.
- Verify live changes between two browser contexts and reconnection after the live-update stream is interrupted.
- Add API integration tests for server-side validation, authorization, CSRF protection, transactional moves, conflict handling, and parameterized handling of SQL-like input.
- Verify migrations and seed data against a new database and verify that restarting against an existing database does not restore deleted or edited sample data.
- Verify the important layout and interactions at both desktop and representative mobile viewport sizes.
- Add focused unit tests where they provide useful coverage of non-trivial logic.
- Fix every defect discovered during testing before considering the MVP complete.
- Run the relevant lint, test, and production build commands as part of final verification.
- Build and smoke-test the production Docker image with its SQLite data stored on a persistent volume.

## Completion and Handoff

Work is complete only when:

- Every MVP requirement is implemented.
- All automated tests pass in Chromium.
- Linting and the production build pass.
- Backend integration tests, live-update tests, and the production Docker smoke test pass.
- The app has been manually checked at desktop and mobile viewport sizes.
- No known defects remain.
- The development server is started and left running so the user can access the app.
- The final response includes the local URL, verification results, and any important limitations.
