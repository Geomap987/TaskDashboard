# Code Review

Comprehensive review of the Family Board application. Reviewed at commit `9fc16f6` on a clean working tree.

Scope: all of `backend/src` (35 files), `frontend/src`, `frontend/e2e`, build and deployment configuration, and the repository documentation set.

**All recommended fixes have since been applied.** See [Resolution status](#resolution-status) for what changed and what still needs browser verification. Findings below are written in the present tense of the original review; the status table records the outcome of each.

## Verification status

Re-run after the fixes were applied. All non-E2E checks pass:

| Check | Before | After |
| --- | --- | --- |
| `npm --prefix backend test` | 62 passed | 65 passed (10 files) |
| `npm --prefix backend run typecheck` | Clean | Clean |
| `npm --prefix backend run build` | Clean | Clean |
| `npm --prefix frontend test` | 9 passed | 9 passed (2 files) |
| `npm --prefix frontend run lint` (oxlint) | Clean | Clean |
| `npm --prefix frontend run build` | Succeeds | Succeeds |

Production bundle, before and after:

| Asset | Before | After |
| --- | --- | --- |
| Background image | 1,019.71 kB | 20.03 kB (WebP) |
| `index.js` | 265.55 kB (gzip 83.15) | 265.85 kB (gzip 83.37) |
| `index.css` | 15.70 kB (gzip 4.24) | 15.74 kB (gzip 4.26) |
| **Total** | **~1,301 kB** | **~302 kB** |

Playwright end-to-end tests were **not** run, before or after. `PLAN.md` and `README.md` require explicit user approval before an E2E run, and no such approval has been given.

## Resolution status

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | Rename editor pre-fills a stale column name | High | Fixed |
| 2 | HTML shell and unhashed icons cached for a year | High | Fixed, with test |
| 3 | SSE keep-alive writes without destroyed guard | Medium | Fixed |
| 4 | No-op mutations bump version and broadcast | Medium | Not changed (deliberate) |
| 5 | No security response headers | Medium | Fixed, with test |
| 6 | Background image is 1 MB | High | Fixed (98% smaller) |
| 7 | Fixed-attachment background harms scrolling | Medium | Fixed |
| 8 | Dialogs lack focus trap, Escape, focus restore | Medium | Fixed (native `dialog`) |
| 9 | `App.tsx` is 1,280 lines | Medium | Fixed (split into 4 files) |
| 10 | Validation limits duplicated across packages | Low | Fixed (drift test added) |
| 11 | `readBoard()` runs outside the transaction | Low | Documented |
| 12 | 30-day absolute session lifetime | Note | Not changed (deliberate) |
| 13 | Expired sessions cleaned up opportunistically | Low | Not changed (deliberate) |
| 14 | Rate limiting covers only login | Low | Not changed (deliberate) |
| 15 | Dead assets shipped and stored | Low | Fixed (4 files deleted) |
| 16 | Stray working-tree artifacts | Low | Fixed (6 files deleted) |
| 17 | Redundant `frontend/.gitignore` | Low | Fixed (deleted) |

Findings 4, 12, 13, and 14 were left alone on purpose: each is a trade-off that is correct for a single-instance, single-shared-code family app, and the original review recommended no action on them. They remain documented above so the reasoning is not lost.

### Outstanding verification

Two changes are not covered by any unit test and need a browser to confirm:

- **Finding 8**, the native `<dialog>` conversion. The E2E selectors were checked against the new markup by inspection and should still resolve: `getByRole('alertdialog')` matches the explicit `role` on `ConfirmDialog`, and `getByRole('dialog', { name: 'Move task' })` matches the `aria-labelledby` heading. What inspection cannot confirm is `showModal()` behavior, backdrop-click dismissal, and Escape handling in a real browser.
- **Findings 6 and 7**, the WebP background and the `background-attachment` change. The image was compared against the original at its 560 px display size and is visually identical, but the live page has not been rendered.

The Playwright suite covers exactly these paths. Running `npm --prefix frontend run test:e2e` is the recommended next step, once approved.

## Summary

This is a well-built codebase. The data layer in particular is stronger than most projects of this size: the same invariants are enforced independently at three levels (SQL `CHECK` constraints on STRICT tables, the `validateDatabaseIntegrity` sweep, and application-level `requireContiguous` assertions), and the test suite genuinely exercises the hard paths, including transaction rollback, seed-once behavior, CSRF rejection, SQL-like input, and persistence across a restart.

The findings below are mostly refinements rather than structural problems. Two items are worth acting on soon: a live-update bug in the column rename editor that can silently revert another family member's change, and a 1 MB background image that accounts for 97 percent of the production payload.

Nothing in this review requires abandoning the "keep it simple, never over-engineer" principle from `AGENTS.md`. Where a finding could tempt an over-engineered fix, the recommended action says so explicitly.

## Strengths

- **Layered data integrity.** Length limits, trimming, NUL rejection, singleton enforcement, and position uniqueness all exist as SQL constraints *and* as application checks. `integrity.ts` re-validates the whole database at startup and before accepting a backup.
- **Correct multi-row reordering.** `stageAndApplyFinalOrder` stages tasks into temporary globally-unique positions before writing final positions, which is the right way to avoid tripping the `(column_id, position)` unique index mid-transaction. The delete path reuses it correctly, and rollback is tested.
- **End-to-end optimistic concurrency.** `expectedVersion` on every mutation, guarded by a conditional `UPDATE ... WHERE version = ?` inside an `immediate` transaction, surfacing as a 409 that the client turns into a board reload plus a plain-language notice.
- **Sound authentication.** Argon2id hashing, opaque tokens persisted only as SHA-256 digests, a conditional rotation that cannot race, full session invalidation on rotation and recovery, uniformly generic auth failures, and rate limiting that counts only failed attempts.
- **Honest single-instance design.** The SQLite and in-process SSE constraints are stated in `AGENTS.md` and reflected in the code rather than papered over.

## Findings

Severity: **High** means fix soon, **Medium** means fix when convenient, **Low** means judgment call or hygiene, **Note** means an accepted trade-off recorded deliberately.

### 1. Rename editor pre-fills a stale column name after a live update (High)

`frontend/src/App.tsx:822` — `EditableColumnTitle`

```ts
const [value, setValue] = useState(title)
```

`value` is initialized once. `KanbanColumn` is keyed by `column.id`, so when a column is renamed in another browser and arrives over SSE, React preserves this component's state and `value` keeps the old name. The collapsed header renders the `title` prop and therefore looks correct, which hides the problem.

Failure scenario: Browser A renames `Doing` to `In Progress`. Browser B, already open and having never edited that column, correctly shows `In Progress` in the header. A user in Browser B clicks rename: the input is pre-filled with `Doing`. Saving writes `Doing` back, silently reverting Browser A's change. The board version check does not help, because this is a legitimate new mutation from a client with fresh state.

This matters more than a typical stale-state bug because cross-browser synchronization is the app's core promise.

**Action:** Seed the input when the editor opens rather than at mount.

```ts
onClick={() => { setValue(title); setError(''); setIsEditing(true) }}
```

Equivalent alternative: `useEffect(() => { if (!isEditing) setValue(title) }, [title, isEditing])`. The first is simpler and has no effect ordering to reason about.

### 2. The HTML shell and unhashed icons are cached for one year (High)

`backend/src/app.ts:81-88`

```ts
app.register(fastifyStatic, {
  root: options.frontendRootPath,
  prefix: "/",
  index: false,
  immutable: true,
  maxAge: "1 year",
})
```

The immutable one-year policy is applied to the entire `frontend/dist` root. The `onRequest` hook only forces `cache-control: no-store` on paths starting with `/api/`. The `/` route and the SPA not-found handler both pass `cacheControl: false`, so the ordinary entry paths are safe — but a direct `GET /index.html` is served by the static plugin and receives `public, max-age=31536000, immutable`. The same applies to `favicon.svg` and `icons.svg`, which Vite copies from `public/` without content hashes.

Failure scenario: a user or a link lands on `/index.html` once. After the next deploy, that browser serves the cached shell from disk for up to a year. The shell references `assets/index-MoCr-q9o.js`, which no longer exists, producing a blank page recoverable only by a hard refresh. Vite-hashed files under `/assets/` are the only files for which `immutable` is actually correct.

**Action:** Scope the immutable policy to hashed assets. Either register the static plugin with `prefix: '/assets/'` and serve the handful of root files explicitly, or keep the single registration and add a `setHeaders` callback that sends `no-store` for `.html` and a short `max-age` for root-level files.

### 3. SSE keep-alive writes without the destroyed-socket guard (Medium)

`backend/src/board/routes.ts:73`

```ts
keepAlive: () => reply.raw.write(": keep-alive\n\n"),
```

`writeVersion` in the same handler correctly guards with `if (closed || reply.raw.destroyed) return`; `keepAlive` does not. `BoardEventHub.keepAlive()` removes a subscriber only when `write` throws synchronously, but a write to an already-destroyed socket surfaces asynchronously as an `error` event or `ERR_STREAM_WRITE_AFTER_END`, so the hub would not evict the subscription.

In practice `request.raw.once("close", close)` unsubscribes first, making this a narrow race. It is still an unguarded write inside a timer that fires every 15 seconds for the entire life of the process.

**Action:** Apply the same guard as `writeVersion`.

### 4. No-op mutations still bump the version and broadcast (Medium)

`backend/src/board/board-service.ts:345-374` and `:241-256`

`mutate()` increments `boards.version` before running the operation. `renameColumn` then uses `ne(boardColumns.name, command.name)`, so renaming a column to the name it already has updates zero rows — yet the version still advances, `publish()` fires, and every connected browser refetches the entire board. `editTask` behaves the same way when the submitted text is unchanged.

Harmless at family scale, but it means the version number does not strictly correspond to observable board changes, which is mildly surprising for a value the whole conflict-detection scheme is built on.

**Action:** Optional. If addressed, the cleanest approach is to have the operation report whether it changed anything and skip the increment and publish when it did not. Do not restructure `mutate()` for this alone.

### 5. No security response headers (Medium)

`backend/src/app.ts` — confirmed absent: no `X-Content-Type-Options`, no `Referrer-Policy`, no `X-Frame-Options` or CSP `frame-ancestors`.

Actual XSS exposure is low: React escapes all task and column text, and no code path uses `dangerouslySetInnerHTML`. The real gap is framing. Nothing prevents a third-party page from embedding the deployed board in an invisible iframe and overlaying bait on the sign-in form or the `Delete task` button. `AGENTS.md` commits to restricting cross-origin access; the Origin check covers requests, and headers are the missing half.

**Action:** Add `@fastify/helmet`, or set three headers in the existing `onRequest` hook. A strict policy works here without tuning, because Vite emits a linked stylesheet and a module script with no inline `<style>` or `<script>`:

- `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; base-uri 'self'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: same-origin`

Verify the CSP against the built output before deploying; `background-attachment` and the Google-font-free CSS should need no exceptions.

### 6. Background image is 1 MB and 97 percent of the payload (High, performance)

`frontend/src/assets/background-rockets.png`, used at `frontend/src/App.css:17`

Measured production build output:

```
dist/assets/background-rockets-Csps147-.png  1,019.71 kB
dist/assets/index-MoCr-q9o.js                  265.55 kB (gzip 83.15 kB)
dist/assets/index-BSpKLPp0.css                  15.70 kB (gzip  4.24 kB)
dist/index.html                                  0.51 kB
```

PNG does not compress further in transit, so this is roughly 1 MB on the wire before the board is usable, against about 88 kB gzipped for all of the actual application. `AGENTS.md` requires the app stay fully usable on mobile devices, where this is a multi-second delay on a slow connection.

The image is used as a repeating tile at `background-size: 560px auto`, so the full-resolution source is far larger than anything that gets displayed.

**Action:** This is the single largest available win. Re-encode a seamless 560 px-wide tile as WebP or AVIF; that should land in the 20 to 60 kB range, a reduction of roughly 95 percent with no visible difference. Alternatively drop the image and keep the layered radial-gradient background already defined on `.app-shell`, which is closer to the calm, uncluttered aesthetic `AGENTS.md` asks for.

### 7. Fixed-attachment repeating background harms scroll performance (Medium, performance)

`frontend/src/App.css:22`

```css
background-attachment: fixed, fixed;
```

A fixed-attachment background forces the browser to repaint the full-viewport background on every scroll frame, and it is unreliable or silently ignored on iOS Safari. Combined with `backdrop-filter: blur(18px)` on the sticky topbar, this is a well-known cause of janky scrolling on exactly the mobile devices this app targets.

**Action:** Use `background-attachment: scroll`. If the parallax effect is wanted on desktop, keep `fixed` behind `@media (hover: hover) and (pointer: fine)`.

### 8. Dialogs lack focus trapping, Escape handling, and focus restoration (Medium, accessibility)

`frontend/src/App.tsx` — `TaskDialog:1050`, `MoveTaskDialog:1175`, `ConfirmDialog:1249`

All three declare `role="dialog"` or `role="alertdialog"` with `aria-modal="true"` and autofocus a control, which is a good start. None of them:

- traps Tab focus inside the dialog, so keyboard users tab straight through into the board behind it while the dialog claims to be modal;
- closes on Escape, the universally expected dismissal key;
- returns focus to the triggering button on close, leaving screen-reader users at the top of the document.

`AGENTS.md` commits to keyboard usability and accessible alternatives throughout, and this is the one place the implementation falls short of that.

**Action:** The smallest correct fix is the native `<dialog>` element with `showModal()`, which provides focus trapping, Escape dismissal, focus restoration, and inertness of background content for free — and would let you delete the hand-rolled `.dialog-backdrop` mousedown plumbing in all three components. This is a simplification, not an addition.

### 9. `App.tsx` is 1,280 lines holding twelve components (Medium, maintainability)

`frontend/src/App.tsx`

The file contains `App`, `Topbar`, `LoadingScreen`, `FullPageMessage`, `SignInScreen`, `KanbanColumn`, `EditableColumnTitle`, `SortableTask`, `TaskPreview`, `TaskDialog`, `MoveTaskDialog`, and `ConfirmDialog`. `App` alone holds fifteen `useState` calls and two substantial effects, including the live-update reconnection logic — the most subtle code in the frontend, currently buried in the middle of a very long file.

**Action:** A pure file split, no logic changes: move the three dialogs to `dialogs.tsx`, `SignInScreen` and the full-page states to `screens.tsx`, and the column and task components to `board-view.tsx`. This leaves `App.tsx` as the auth state machine, the mutation runner, and the live-update effect, which is the part worth reading carefully. Explicitly do **not** introduce a state management library or a reducer refactor; the current local-state approach is appropriate for this scope.

### 10. Validation limits are duplicated across the package boundary (Low)

`backend/src/domain/validation.ts:1-3` and `frontend/src/board.ts:1-4`

The limits `80 / 600 / 30` and the NFC-normalize-then-trim rule are implemented independently in both packages, connected only by the comment "Limits use Unicode code points to match backend validation exactly." They agree today, and both correctly count code points rather than UTF-16 units.

Because there is no shared module and no test asserting agreement, a future change to one side fails silently: client-side validation passes, then the server returns a 400 the user cannot act on.

**Action:** Do not create a shared workspace package for three numbers — that is the over-engineered fix. Add a single assertion instead. A frontend unit test that hardcodes the expected values with a comment pointing at `backend/src/domain/validation.ts`, or an E2E check that submits a title of exactly 81 characters and expects the client to reject it before any request is made.

### 11. `readBoard()` runs outside the mutation transaction (Low)

`backend/src/board/board-service.ts:238`, `:255`, `:278`, `:342`, `:373`

Every mutation commits its transaction and then re-reads the board in separate statements. This is correct today, but only because three things hold simultaneously: better-sqlite3 is fully synchronous, Node runs the handler on a single thread with no `await` between the commit and the read, and the deployment is pinned to one instance. If any one of those changes, a concurrent commit could land in between and the response would report a board state that is newer than the mutation that produced it.

None of this is written down in the code.

**Action:** Add a short comment at `mutate()` stating the invariant, so that a future refactor toward an async driver does not quietly introduce a torn read. No code change.

### 12. Session lifetime is 30 days, absolute and non-sliding (Note)

`backend/src/auth/session.ts:6`

`SESSION_TTL_SECONDS = 30 * 24 * 60 * 60`, with no idle timeout and no renewal on activity. `AGENTS.md` requires only "a finite expiration," so this is compliant, and for a shared family code on a family device the convenience trade-off is reasonable.

Recording it so the choice is visible: a lost or stolen device retains board access for up to 30 days unless someone rotates the code. Rotation does invalidate every session immediately, which is the right mitigation and is implemented and tested.

**Action:** None required. If the trade-off is revisited, 7 days or an idle-based expiry would narrow the window without meaningfully hurting the family-device experience.

### 13. Expired session rows are cleaned up only opportunistically (Low)

`backend/src/auth/session.ts:35`, `backend/src/server.ts:29`

`deleteExpiredSessions` runs once at startup, `createSession` prunes on each sign-in, and `sessionIsValid` deletes a single expired row when it happens to encounter one. A long-running instance where nobody signs in accumulates expired rows indefinitely.

The growth is negligible in practice — a handful of rows per family per month, each about 50 bytes.

**Action:** Optional. The 15-second `sessionValidationTimer` in `app.ts` is an obvious place to piggyback, but doing so trades a rare unbounded read for a guaranteed write every 15 seconds, which is probably a worse deal on a Railway volume. Leaving it alone is defensible.

### 14. Rate limiting covers only the login endpoint (Low)

`backend/src/app.ts:72` registers the plugin with `global: false`; only `POST /api/auth/login` creates a limiter.

Two consequences. Unauthenticated requests to any `/api/` route run a SQLite lookup in `sessionIsValid` before being rejected, so a flood costs database reads. And an authenticated client faces no limit on board mutations or on the number of concurrent SSE subscriptions it can open, each of which holds a socket and is polled every 15 seconds.

Given a single shared access code, a family-sized audience, and Railway's own edge, this is proportionate rather than a hole.

**Action:** Optional hardening if the app is ever exposed more broadly: a generous global limit, plus a cap on concurrent SSE subscriptions per session token in `BoardEventHub.subscribe`.

### 15. Dead assets shipped and stored (Low, hygiene)

- `frontend/public/icons.svg` — 5 kB, copied into `dist/` on every deploy, referenced nowhere in `src/`, `index.html`, or the E2E specs. The UI uses `lucide-react` components instead.
- `frontend/src/assets/hero.png` (13 kB), `react.svg`, `vite.svg` — Vite scaffolding leftovers, never imported, so not bundled, but still in the repository.

Confirmed by grep: the only referenced asset in `src/assets` is `background-rockets.png`.

**Action:** Delete all four files.

### 16. Stray working-tree artifacts (Low, hygiene)

`frontend/debug.log`, `frontend/dev-server.log`, `frontend/dev-server-error.log`, and `frontend/test-results/manual-desktop.png`, `manual-desktop-full.png`, `manual-mobile.png`.

All are correctly gitignored and none is tracked (verified: no build output, database, or log file appears in `git ls-files`). They are leftovers from manual verification.

**Action:** Delete them. Cosmetic only.

### 17. Redundant `frontend/.gitignore` (Low, hygiene)

The root `.gitignore` already covers `node_modules/`, `dist/`, `test-results/`, and `*.log` for every subdirectory. `frontend/.gitignore` is the unmodified Vite template and adds nothing except editor patterns.

**Action:** Optional. Delete it, or fold its few unique editor entries into the root file.

## Test coverage assessment

Backend coverage is genuinely strong. The 62 tests include the cases that are easy to skip and expensive to get wrong: cross-origin rejection and missing-Origin state changes, failed-attempt-only rate limiting, rotation invalidating live sessions, conditional rotation preventing a concurrent double-success, SQL-like and HTML-like input stored as ordinary text, stale-version 409 with authoritative state preserved, rollback of staged positions after a mid-delete failure, seed-once semantics, refusal to seed a non-empty database, STRICT tables rejecting bad storage classes, and edits surviving a database reopen.

Gaps worth noting:

- **No component-level frontend tests.** `frontend/src` has unit tests only for `board.ts` (9 assertions across `getTaskMoveTarget` and the text rules) and `api.ts`. All UI behavior is delegated to Playwright. This is a legitimate reading of `AGENTS.md`, which nominates Playwright for integration testing — but it is why finding 1 exists undetected. A single test rendering `EditableColumnTitle` with a changing `title` prop would have caught it.
- **The SSE keep-alive path in finding 3 is untested.** `board-events.test.ts` covers publish ordering, reconnect version reporting, and closure on sign-out, invalidation, and shutdown, but not a keep-alive write racing socket destruction.
- **E2E `auth.spec.ts` is thin** at 28 lines, covering wrong code, refresh persistence, and sign-out. Session expiration and rotation are covered at the backend level instead, which is a reasonable division.

## What was applied

Changes are grouped by the file they landed in.

**Backend**

- `src/app.ts` — Replaced the blanket `immutable: true, maxAge: "1 year"` static policy with a `setHeaders` callback driven by a new `staticCacheControl` helper: `no-store` for `.html`, one year immutable only for content-hashed files under `/assets/`, one hour for everything else (finding 2). Added `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` to the existing `onRequest` hook (finding 5). The CSP keeps `style-src 'unsafe-inline'` because dnd-kit writes drag transforms to the style attribute; that exception is commented in place.
- `src/board/routes.ts` — Gave the SSE `keepAlive` callback the same `closed || reply.raw.destroyed` guard that `writeVersion` already had (finding 3).
- `src/board/board-service.ts` — Documented the three assumptions that make the commit-then-read pair in `mutate()` atomic (finding 11).
- `src/app.test.ts` — Two new tests: one asserting the three-way cache-control split, one asserting the security headers including the deliberate `unsafe-inline` style exception.
- `src/domain/validation.test.ts` — New test that reads `frontend/src/board.ts` and asserts all three code-point limits match (finding 10). Placed on the backend because that is where the authoritative limits live and where `node:fs` is already idiomatic; the frontend's `tsconfig.app.json` deliberately excludes Node types from browser code.

**Frontend**

- `src/App.tsx` — Reduced from 1,280 lines to 548 by extracting three modules (finding 9). What remains is the auth state machine, the mutation runner, and the live-update effect.
- `src/dialogs.tsx` (new) — `TaskDialog`, `MoveTaskDialog`, and `ConfirmDialog`, all three rebuilt on a shared `ModalDialog` wrapper around the native `<dialog>` element (finding 8). This supplies the focus trap, Escape dismissal, and background inertness for free. Escape is intercepted via `onCancel` and turned into an `onClose` call so React stays the owner of whether the dialog is mounted; focus is explicitly restored to the triggering element on unmount. Backdrop-click dismissal is preserved by testing the click against the dialog's bounding box, which distinguishes a true backdrop click from a click on the card's own padding.
- `src/board-view.tsx` (new) — `KanbanColumn`, `EditableColumnTitle`, `SortableTask`, `TaskPreview`. `EditableColumnTitle` now seeds its input from the current `title` prop when the editor opens rather than at mount, which is the fix for finding 1.
- `src/screens.tsx` (new) — `Topbar`, `LoadingScreen`, `FullPageMessage`, `SignInScreen`.
- `src/App.css` — `.dialog` is now the dialog element itself with a `::backdrop` rule, replacing the `.dialog-backdrop` overlay div; width changed from `min(100%, 520px)` to `min(calc(100vw - 40px), 520px)` to preserve the 20 px gutter the overlay used to provide (finding 8). `background-attachment` is now `scroll`, with `fixed` restored only under `@media (hover: hover) and (pointer: fine)` (finding 7).
- `src/assets/background-rockets.webp` — Replaces the 1,019.71 kB PNG at 20.03 kB, a 98 percent reduction (finding 6). Encoded at 1,120 px, double the 560 px tile size the CSS displays, so it stays crisp on high-density screens.

While editing the extracted components, `React.FormEvent` was replaced with an imported `FormEvent` type in all three places it appeared; the React 19 types mark the namespace form deprecated.

**Deletions**

- `frontend/public/icons.svg`, `frontend/src/assets/hero.png`, `react.svg`, `vite.svg` (finding 15).
- `frontend/debug.log`, `dev-server.log`, `dev-server-error.log`, and three `test-results/manual-*.png` screenshots (finding 16).
- `frontend/.gitignore`, fully subsumed by the root file (finding 17).

No commits were created, per `AGENTS.md`. All changes are left uncommitted for review.

## Constraints observed during this review

Per `AGENTS.md` and `PLAN.md`: no Git commits were created, no Playwright run was performed without explicit approval, no emojis appear in this document, and no scope beyond the MVP is proposed. Every recommendation above is either a defect fix, a deletion, or a straight refactor — none introduces a feature, an abstraction layer, or a dependency beyond the optional `@fastify/helmet` in finding 5.
