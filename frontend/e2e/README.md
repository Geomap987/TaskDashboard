# End-to-End Tests

The end-to-end test suite uses Playwright with Chromium. Before a run, it
removes only its disposable `test-results/e2e.sqlite` database. Playwright then
builds the frontend and backend, starts the compiled Fastify application at
`http://127.0.0.1:4317`, and runs tests against the same-origin production
frontend and API.

Browsers run in headless mode by default, so no browser window appears during a
standard test run.

## Test cases

### Desktop board tests

The tests in `auth.spec.ts`, `board.spec.ts`, `devices.spec.ts`, and `live-updates.spec.ts` verify
that:

1. An incorrect shared access code is rejected, a correct code creates a
   session, the session survives refresh, and sign-out removes access.
2. The initial family board displays exactly four populated columns, eight
   tasks, and one prominent Add Task button in To Do.
3. Submitting a new task without a title shows a validation error, while a
   valid title and optional details create the task in To Do.
4. An existing task's title and details can be edited.
5. Canceling a deletion keeps the task, while confirming the deletion removes
   it and updates the total task count.
6. A column can be renamed inline, while empty and duplicate names are
   rejected.
7. A task can be moved with the Move Task control or dragged to another column.
8. Hovering a dragged task over populated areas highlights all four columns,
   with each highlight matching that column's accent color.
9. Accepted changes remain after refresh because they are stored in SQLite.
10. A committed change appears in a second signed-in browser without refresh,
    and that browser catches up after temporarily going offline.
11. Several browsers can be signed in with the one shared code; the Devices
    dialog lists them, can sign one out or all others out, and a signed-out
    browser that is viewing the board returns to the sign-in screen.
12. A moved task appears in its new column at once, and returns to its old
    column with an error notice if the server refuses the move.

Tests use the shared code `family test access code` only with the disposable
test database. They never use a development or production database.

### Mobile test

The test in `mobile.spec.ts` uses Pixel 7 emulation and verifies that:

- All four columns remain available on a mobile viewport.
- Task actions remain visible, labeled, and usable.
- A task can be created with touch-style tap interactions.
- The board scrolls horizontally.
- Drag handles use the touch-action setting required for touch dragging.
- Primary task controls meet the intended minimum touch-target height.
- The top bar and the Devices dialog fit the phone screen without horizontal
  overflow, and their controls are at least 44 pixels in size.

The mobile test checks the touch drag configuration but does not simulate a
complete touch drag between columns. Cross-column dragging is exercised by the
desktop mouse test.

## Running the tests

Run these commands from the repository root in Windows PowerShell.

### Standard headless run

```powershell
npm.cmd --prefix frontend run test:e2e
```

### Show the browser window

```powershell
npm.cmd --prefix frontend run test:e2e -- --headed
```

### Open Playwright's interactive UI

```powershell
npm.cmd --prefix frontend run test:e2e -- --ui
```

### Debug tests step by step

```powershell
npm.cmd --prefix frontend run test:e2e -- --debug
```

### Run only the desktop project

```powershell
npm.cmd --prefix frontend run test:e2e -- --project=chromium-desktop
```

### Run only the mobile project

```powershell
npm.cmd --prefix frontend run test:e2e -- --project=chromium-mobile
```

### Run one test file

```powershell
npm.cmd --prefix frontend run test:e2e -- e2e/board.spec.ts
```

### Run tests whose names match text

```powershell
npm.cmd --prefix frontend run test:e2e -- --grep "drag and drop"
```

Options can be combined. For example, run only the mobile tests with a visible
browser window:

```powershell
npm.cmd --prefix frontend run test:e2e -- --project=chromium-mobile --headed
```

If running commands from inside the `frontend` directory, omit
`--prefix frontend`:

```powershell
npm.cmd run test:e2e -- --headed
```

## Test artifacts

The Playwright configuration retains a trace when a test fails. Open a trace
with:

```powershell
npm.cmd --prefix frontend exec playwright show-trace frontend/test-results/<test-folder>/trace.zip
```

Replace `<test-folder>` with the failed test's output directory shown in the
terminal.
