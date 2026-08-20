# Database Design Review

This is the approved SQLite design implemented in Phase 2. It retains exactly
six application tables. It adds no four-column triggers, cascade deletes, or
speculative indexes. The Phase 3 authentication and Phase 4 mutation behavior
specified here are now implemented.

The machine-readable companion is
[`database-schema.review.json`](./database-schema.review.json).

## Sources of Truth

The design artifacts explain intent but never change a database. After
approval, the two executable artifacts have distinct roles:

- The Drizzle TypeScript schema describes the current model to application
  code, supplies inferred types and relations, and supports type-safe queries.
- Committed, ordered SQL migrations are the physical and historical source of
  truth for creating or upgrading databases. Production startup applies only
  these migrations. It never uses `drizzle-kit push`, runtime schema sync, or
  schema recreation.

The TypeScript schema must match the state produced by the latest migration. If
they disagree, the migration history describes the real deployed database and
the TypeScript schema must be corrected.

Drizzle also maintains its internal `__drizzle_migrations` bookkeeping table.
That is migration metadata, not a seventh application table or product entity.

## Six-Table Model

- `app_metadata`: permanent first-run initialization marker.
- `boards`: singleton board and optimistic-concurrency counter.
- `board_columns`: exactly four ordered, renameable columns.
- `tasks`: ordered tasks containing only title and details.
- `access_codes`: singleton Argon2id encoded access-code hash.
- `sessions`: SHA-256 hashes of opaque session tokens and their expiration.

The schema intentionally contains no users, roles, additional boards, activity
history, archives, imports, exports, or analytics.

## STRICT Table Recommendation

Use `STRICT` for all six application tables, provided the selected Node SQLite
driver reports SQLite 3.37.0 or newer in local, test, and production images.
`STRICT` is a good fit because every column uses `INTEGER`, `TEXT`, or `BLOB`.
It rejects values that cannot be losslessly converted to the declared type and
lets integrity checks validate stored types.

The tradeoff is compatibility: every runtime and maintenance client must
understand `STRICT`. The first implementation step must verify the bundled
SQLite version. If Drizzle does not expose the table option, the reviewed SQL
migration will append `STRICT` explicitly. This does not require another table
or a different on-disk data format. See SQLite's official
[STRICT table documentation](https://www.sqlite.org/stricttables.html).

## Canonical Text and Length Rules

Column names, task titles, and task details follow one server-side pipeline:

1. Require a JavaScript string.
2. Normalize it to Unicode NFC.
3. Apply ECMAScript `String.prototype.trim()`.
4. Reject U+0000 anywhere in the result.
5. Count code points with `Array.from(value).length`.
6. Apply the field limit and store exactly that canonical result.

Limits are 30 code points for a column name, 80 for a task title, and 600 for
task details. Names and titles require at least one code point; details may be
empty. A code-point limit is intentionally not a UTF-16 code-unit, UTF-8 byte,
or user-perceived grapheme limit.

SQLite `length(TEXT)` provides the matching code-point backstop, while
`instr(value, char(0)) = 0` rejects U+0000. `CHECK(value = trim(value))` also
rejects surrounding U+0020 spaces; canonical Unicode whitespace trimming
remains a server responsibility because SQLite's default `trim` is narrower.
SQLite documents that
[`length(TEXT)` counts Unicode code points](https://www.sqlite.org/lang_corefunc.html#length).

Before a rename, the server calls JavaScript `toLowerCase()` on each canonical
NFC name and rejects a comparison key already used by another column. The
`UNIQUE(board_id, name COLLATE NOCASE)` constraint is an additional
ASCII-case-insensitive database backstop.

Access codes are an explicit exception: they are opaque secrets and are never
trimmed or Unicode-normalized.

## Constraints and Timestamps

- Singleton table IDs are constrained to `1`.
- Column positions are restricted to `0` through `3` and unique per board.
- Column foreign keys use `ON DELETE RESTRICT`.
- Task positions are non-negative and unique per column.
- Task foreign keys use `ON DELETE RESTRICT`.
- `boards`, `tasks`, and `access_codes` require positive timestamps and enforce
  `updated_at >= created_at`.
- Sessions require `expires_at > created_at`.
- Only `sessions.expires_at` receives a non-constraint index, because expired
  session cleanup needs it. Primary keys and required uniqueness constraints
  provide all other indexes.

The database prevents negative and duplicate task positions. It does not prove
that positions have no gaps. Position contiguity is maintained by application
transactions and checked before commit and during startup; no trigger is used.

## Optimistic Concurrency

`boards.version` is an increasing counter on the one board row. It is not a
snapshot, board copy, or activity-history record.

Every board mutation carries `expectedVersion` and follows this protocol on a
single connection:

1. Validate and canonicalize the request before opening a transaction.
2. Execute `BEGIN IMMEDIATE`, which obtains the write transaction at the start.
3. Execute the conditional compare-and-swap:

   ```sql
   UPDATE boards
   SET version = version + 1, updated_at = :now
   WHERE id = 1 AND version = :expected_version
   RETURNING version;
   ```

4. If no row is returned, execute `ROLLBACK` and return HTTP 409 so the client
   reloads authoritative board state.
5. If one row is returned, perform the requested mutation and ordering work in
   that same transaction.
6. Check the affected ordering invariants and commit.
7. Publish the new version to SSE clients only after commit.

Any later error explicitly rolls back both the mutation and version increment.
`BEGIN IMMEDIATE` can fail with `SQLITE_BUSY` when another writer holds the
database; after the five-second busy timeout that is a retryable availability
error, not a version conflict. SQLite's transaction behavior is described in
its official [`BEGIN IMMEDIATE` documentation](https://www.sqlite.org/lang_transaction.html#deferred_immediate_and_exclusive_transactions).

## Temporary-Position Reorder Algorithm

The move API supplies `targetColumnId` and `targetIndex`. `targetIndex` is
interpreted against the destination list after first removing the moved task
when source and destination are the same. Valid values are zero through the
resulting destination length, inclusive.

After the version compare-and-swap succeeds inside the same `BEGIN IMMEDIATE`
transaction:

1. Load all tasks in the source and destination columns ordered by `position`,
   then `id`. Reject missing records, an invalid index, or non-contiguous input.
2. Build the exact final task-ID arrays in memory. A same-column move removes
   then reinserts the task; a cross-column move removes it from the source and
   inserts it into the destination.
3. Let `affectedCount` be the number of existing tasks in the union of affected
   columns. Read the maximum position in the whole task table and calculate
   `tempBase = maxPosition + affectedCount + 1`. Abort before writing if that
   could exceed SQLite's signed 64-bit integer range.
4. Assign every existing affected task a globally unique temporary position of
   `tempBase + ordinal`, leaving `column_id` unchanged. These values are
   non-negative and cannot collide with final or other temporary positions.
5. For deletion, delete the staged task. For a cross-column move, change the
   moved task's column. Then assign every remaining affected task its final
   column and contiguous zero-based position.
6. Update `updated_at` on tasks whose column or position changed. A new task is
   normally appended directly at the destination count, so it does not need
   staging.
7. Query each affected column before commit and require its positions to equal
   exactly `0` through `count - 1`. Roll back on any discrepancy.

No temporary position can survive a successful commit. A rollback restores the
original positions and board version.

## Migrations Must Tolerate Unseeded Databases

Migrations are forward-only and execute before seeding. Every migration must
succeed when all preceding schemas exist but all six application tables contain
no rows. Therefore:

- A migration never assumes the board, initialization marker, access-code row,
  or tasks already exist.
- Row-dependent data transformations use existence guards and become safe
  no-ops on an unseeded database.
- Migrations do not create sample rows or `app_metadata`; the separate seed
  transaction owns initialization.
- Migration tests run against both an unseeded database and a seeded database.

Startup never auto-rolls back to older schema versions. A failed migration
stops startup safely.

## First-Run Seed Behavior

After every pending migration has run, seeding opens a transaction and checks
`app_metadata.id = 1`:

- If the marker exists, nothing is inserted or restored.
- If the marker is absent and every business table is empty, insert the board,
  the four columns, the existing eight family tasks, and finally the marker.
- If the marker is absent but any board data exists, fail rather than overwrite
  or guess at a repair.

Writing the marker last in the same transaction prevents partial seed data.
Deleting or editing a sample task never removes the marker, so no restart or
deployment restores it.

## Expanded Startup Integrity Validation

After migration and seeding, but before listening, startup requires:

- `PRAGMA quick_check` to return `ok` and `PRAGMA foreign_key_check` to return no
  rows.
- Exactly one valid `app_metadata` row and one valid `boards` row.
- Board version at least one and valid ordered timestamps.
- Exactly four columns for board `1`, occupying `0`, `1`, `2`, and `3` once
  each.
- Canonical, valid column IDs/names and no duplicate names under server Unicode
  comparison.
- Every task to reference one of those columns and satisfy canonical text,
  code-point, U+0000, and timestamp rules.
- Each column's task positions to equal exactly `0` through `count - 1`; empty
  columns are valid.
- During Phase 2, zero or one valid access-code row. After Phase 3
  initialization, exactly one valid Argon2id encoded hash row.
- Every session hash to be exactly 32 bytes and every expiration to follow its
  creation time. Expired rows may be cleaned up but are not corruption.

Any failure stops startup with a safe error. Startup never repairs, deletes, or
reseeds inconsistent data.

## Phase 3 Access-Code Lifecycle

Phase 2 creates `access_codes` but permits it to be empty. Phase 3 defines this
startup behavior:

1. Read the initial access code from a deployment secret without logging it.
2. If row `1` already exists, ignore the initialization secret; ordinary
   startup never replaces the stored hash.
3. If absent, require and validate the secret, generate the Argon2id encoded
   hash outside a write transaction, then `BEGIN IMMEDIATE` and recheck absence
   before insertion.
4. Insert equal `created_at` and `updated_at` values and commit. The encoded
   Argon2id string retains algorithm, salt, and work parameters with the hash.

After successful initialization, the deployment secret can be removed. Access
codes remain exact opaque values: hidden input is not trimmed or normalized.

Normal rotation runs only in an authenticated deployment shell. The command
reads the current code, new code, and confirmation through hidden prompts; it
never accepts codes as command-line arguments. It verifies the current code and
computes the new hash before `BEGIN IMMEDIATE`, then conditionally updates row
`1` only if its hash still equals the observed hash. It deletes all sessions in
the same transaction. Any mismatch or error rolls everything back.

A separately named recovery mode may skip the current-code check only from an
authenticated deployment shell. It requires explicit typed confirmation,
hidden new-code input, and also deletes all sessions transactionally. Logs may
record only success or failure, never codes, hashes, salts, prompt input, or
tokens.

## Phase 3 Session Tokens

- Generate 32 random bytes with `crypto.randomBytes`, providing 256 bits of
  entropy.
- Put the unpadded base64url encoding in the cookie.
- Store only the SHA-256 hash of the original 32 bytes as the BLOB primary key.
- On the extremely unlikely hash collision, discard the token and generate a
  new one.
- Use a fixed 30-day absolute expiration rather than extending it per request.
- Strictly decode incoming cookies to exactly 32 bytes before hashing and
  lookup; never store or log the raw value.
- Logout deletes the matching hash. Expiration cleanup uses the one explicit
  `expires_at` index. Code rotation and recovery delete every session.

## Persistence, Backup, and Restore

Production uses `/data/family-board.sqlite` on one Railway persistent volume.
Local development uses a configurable file under `backend/data`. SQLite files,
WAL files, and backups remain ignored by Git. Only one backend instance may
open the production database, and the volume must not be a shared network
filesystem.

Use Railway volume snapshots plus an application-consistent SQLite backup.
Copying only the main file while WAL is active is invalid. Before a data-changing
migration, retain a fresh backup; periodically restore one into a disposable
environment and run `PRAGMA integrity_check`.

Restore remains offline: stop the app, retain the current file, install the
selected backup with correct ownership, remove stale WAL/SHM files only while
stopped, run the integrity checks, start once, allow forward migrations, and
verify the board before reopening access.
