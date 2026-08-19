# End-to-End Tests

The end-to-end test suite uses Playwright with Chromium. Playwright starts the
Vite development server automatically, opens the app at
`http://127.0.0.1:4173`, and runs tests in a real browser environment.

Browsers run in headless mode by default, so no browser window appears during a
standard test run.

## Test cases

### Desktop board tests

The tests in `board.spec.ts` verify that:

1. The initial board displays one board, exactly five populated columns, nine
   cards, and an Add Card button for every column.
2. Submitting a new card without a title shows a validation error, while a
   valid title and optional details create the card in the selected column.
3. An existing card's title and details can be edited.
4. Canceling a deletion keeps the card, while confirming the deletion removes
   it and updates the total card count.
5. A column can be renamed inline, while empty and duplicate names are
   rejected.
6. A card can be dragged from one column to another with mouse input.
7. Hovering a dragged card over populated areas highlights all five columns,
   with each highlight matching that column's accent color.
8. Refreshing the page restores the original dummy data and removes changes
   made during the session.

### Mobile test

The test in `mobile.spec.ts` uses Pixel 7 emulation and verifies that:

- All five columns remain available on a mobile viewport.
- Card actions remain visible and usable.
- A card can be created with touch-style tap interactions.
- The board scrolls horizontally.
- Drag handles use the touch-action setting required for touch dragging.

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
