import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import BetterSqlite3 from "better-sqlite3"
import { afterEach, describe, expect, it } from "vitest"

import {
  DatabaseIntegrityError,
  validateDatabaseIntegrity,
} from "./integrity.js"
import { initializeDatabase, migrateDatabase } from "./database.js"
import { seedDatabaseIfNeeded } from "./seed.js"

const temporaryDirectories: string[] = []
const openDatabases: BetterSqlite3.Database[] = []

function openMigratedMemoryDatabase(): BetterSqlite3.Database {
  const sqlite = new BetterSqlite3(":memory:")
  openDatabases.push(sqlite)
  migrateDatabase(sqlite)
  return sqlite
}

function createTemporaryDatabasePath(): string {
  const directory = mkdtempSync(join(tmpdir(), "family-board-"))
  temporaryDirectories.push(directory)
  return join(directory, "nested", "family-board.sqlite")
}

afterEach(() => {
  for (const sqlite of openDatabases.splice(0)) {
    if (sqlite.open) sqlite.close()
  }
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe("database migrations and initialization", () => {
  it("migrates an unseeded database and leaves all application tables empty", () => {
    const sqlite = openMigratedMemoryDatabase()
    migrateDatabase(sqlite)

    const tables = [
      "app_metadata",
      "boards",
      "board_columns",
      "tasks",
      "access_codes",
      "sessions",
    ]
    for (const table of tables) {
      const row = sqlite.prepare(`SELECT count(*) AS count FROM ${table}`).get() as {
        count: number
      }
      expect(row.count).toBe(0)
    }

    const strictRows = sqlite
      .prepare(
        "SELECT name, strict FROM pragma_table_list WHERE name IN ('app_metadata', 'boards', 'board_columns', 'tasks', 'access_codes', 'sessions')",
      )
      .all() as Array<{ name: string; strict: number }>
    expect(strictRows).toHaveLength(6)
    expect(strictRows.every((row) => row.strict === 1)).toBe(true)
  })

  it("seeds the family board exactly once", () => {
    const sqlite = openMigratedMemoryDatabase()

    expect(seedDatabaseIfNeeded(sqlite, 1_700_000_000_000)).toBe(true)
    expect(seedDatabaseIfNeeded(sqlite, 1_800_000_000_000)).toBe(false)
    validateDatabaseIntegrity(sqlite)

    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM boards").get() as { count: number })
        .count,
    ).toBe(1)
    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM board_columns").get() as {
        count: number
      }).count,
    ).toBe(4)
    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM tasks").get() as { count: number })
        .count,
    ).toBe(8)
  })

  it("preserves edited and deleted sample data across restart", () => {
    const databasePath = createTemporaryDatabasePath()
    const first = initializeDatabase({
      databasePath,
      now: 1_700_000_000_000,
    })
    first.sqlite
      .prepare("UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?")
      .run("Feed our cat", 1_700_000_000_001, "task-feed-cat")
    first.sqlite.prepare("DELETE FROM tasks WHERE id = ?").run("task-recycling")
    first.close()

    const second = initializeDatabase({
      databasePath,
      now: 1_800_000_000_000,
    })
    openDatabases.push(second.sqlite)

    expect(
      second.sqlite.prepare("SELECT title FROM tasks WHERE id = ?").get("task-feed-cat"),
    ).toEqual({ title: "Feed our cat" })
    expect(
      second.sqlite.prepare("SELECT id FROM tasks WHERE id = ?").get("task-recycling"),
    ).toBeUndefined()
    expect(
      (second.sqlite.prepare("SELECT count(*) AS count FROM tasks").get() as {
        count: number
      }).count,
    ).toBe(7)
  })

  it("refuses to seed data when the marker is absent but data already exists", () => {
    const sqlite = openMigratedMemoryDatabase()
    sqlite
      .prepare(
        "INSERT INTO boards (id, version, created_at, updated_at) VALUES (?, ?, ?, ?)",
      )
      .run(1, 1, 1, 1)

    expect(() => seedDatabaseIfNeeded(sqlite, 2)).toThrow("already contain data: boards")
    expect(
      sqlite.prepare("SELECT id FROM app_metadata WHERE id = 1").get(),
    ).toBeUndefined()
  })
})

describe("database constraints and integrity checks", () => {
  it("enforces timestamps, field limits, foreign keys, and four column positions", () => {
    const sqlite = openMigratedMemoryDatabase()
    seedDatabaseIfNeeded(sqlite, 1_700_000_000_000)

    expect(() =>
      sqlite.prepare("UPDATE boards SET updated_at = 1 WHERE id = 1").run(),
    ).toThrow()
    expect(() =>
      sqlite.prepare("UPDATE board_columns SET position = 4 WHERE id = 'done'").run(),
    ).toThrow()
    expect(() =>
      sqlite.prepare("UPDATE board_columns SET name = 'to do' WHERE id = 'done'").run(),
    ).toThrow()
    expect(() =>
      sqlite
        .prepare("UPDATE tasks SET title = ? WHERE id = 'task-feed-cat'")
        .run("x".repeat(81)),
    ).toThrow()
    expect(() =>
      sqlite
        .prepare(
          "INSERT INTO tasks (id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run("task-orphan", "missing", "Orphan", "", 0, 1, 1),
    ).toThrow()
  })

  it("uses STRICT tables to reject incompatible storage classes", () => {
    const sqlite = openMigratedMemoryDatabase()
    expect(() =>
      sqlite
        .prepare("INSERT INTO app_metadata (id, initialized_at) VALUES (?, ?)")
        .run(1, Buffer.from([1])),
    ).toThrow(/cannot store BLOB/i)
  })

  it("detects application-maintained task-position gaps", () => {
    const sqlite = openMigratedMemoryDatabase()
    seedDatabaseIfNeeded(sqlite, 1_700_000_000_000)
    sqlite
      .prepare("UPDATE tasks SET position = 10 WHERE id = 'task-clothes-away'")
      .run()

    expect(() => validateDatabaseIntegrity(sqlite)).toThrow(DatabaseIntegrityError)
    expect(() => validateDatabaseIntegrity(sqlite)).toThrow("must be contiguous")
  })

  it("rolls back every statement when a transaction fails", () => {
    const sqlite = openMigratedMemoryDatabase()
    seedDatabaseIfNeeded(sqlite, 1_700_000_000_000)

    const failingMutation = sqlite.transaction(() => {
      sqlite.prepare("UPDATE boards SET version = version + 1 WHERE id = 1").run()
      sqlite
        .prepare("UPDATE board_columns SET position = 0 WHERE id = 'done'")
        .run()
    })

    expect(() => failingMutation.immediate()).toThrow()
    expect(sqlite.prepare("SELECT version FROM boards WHERE id = 1").get()).toEqual({
      version: 1,
    })
    expect(
      sqlite.prepare("SELECT position FROM board_columns WHERE id = 'done'").get(),
    ).toEqual({ position: 3 })
  })
})
