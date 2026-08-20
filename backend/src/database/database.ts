import { mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import BetterSqlite3 from "better-sqlite3"
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3"
import { migrate } from "drizzle-orm/better-sqlite3/migrator"

import * as schema from "./schema.js"
import { validateDatabaseIntegrity } from "./integrity.js"
import { seedDatabaseIfNeeded } from "./seed.js"

const DEFAULT_MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
)
const MINIMUM_STRICT_SQLITE_VERSION = [3, 37, 0] as const

export interface DatabaseContext {
  sqlite: BetterSqlite3.Database
  db: BetterSQLite3Database<typeof schema>
  path: string
  close: () => void
}

export interface InitializeDatabaseOptions {
  databasePath: string
  migrationsFolder?: string
  now?: number
}

function versionIsAtLeast(version: string, minimum: readonly number[]): boolean {
  const actual = version.split(".").map((part) => Number(part))
  return minimum.every((minimumPart, index) => {
    const actualPart = actual[index] ?? 0
    const priorPartsMatch = minimum
      .slice(0, index)
      .every((part, priorIndex) => (actual[priorIndex] ?? 0) === part)
    return !priorPartsMatch || actualPart >= minimumPart
  })
}

function configureConnection(sqlite: BetterSqlite3.Database): void {
  sqlite.pragma("foreign_keys = ON")
  sqlite.pragma("busy_timeout = 5000")
  sqlite.pragma("journal_mode = WAL")
  sqlite.pragma("synchronous = NORMAL")

  const versionRow = sqlite.prepare("SELECT sqlite_version() AS version").get() as {
    version: string
  }
  if (!versionIsAtLeast(versionRow.version, MINIMUM_STRICT_SQLITE_VERSION)) {
    throw new Error(
      `SQLite ${MINIMUM_STRICT_SQLITE_VERSION.join(".")} or newer is required; found ${versionRow.version}`,
    )
  }
}

export function migrateDatabase(
  sqlite: BetterSqlite3.Database,
  migrationsFolder: string = DEFAULT_MIGRATIONS_FOLDER,
): BetterSQLite3Database<typeof schema> {
  configureConnection(sqlite)
  const db = drizzle(sqlite, { schema })
  migrate(db, { migrationsFolder })
  return db
}

export function initializeDatabase(options: InitializeDatabaseOptions): DatabaseContext {
  const databasePath =
    options.databasePath === ":memory:" ? ":memory:" : resolve(options.databasePath)
  if (databasePath !== ":memory:") {
    mkdirSync(dirname(databasePath), { recursive: true })
  }

  const sqlite = new BetterSqlite3(databasePath)
  try {
    const db = migrateDatabase(
      sqlite,
      options.migrationsFolder ?? DEFAULT_MIGRATIONS_FOLDER,
    )
    seedDatabaseIfNeeded(sqlite, options.now)
    validateDatabaseIntegrity(sqlite)

    return {
      sqlite,
      db,
      path: databasePath,
      close: () => sqlite.close(),
    }
  } catch (error) {
    sqlite.close()
    throw error
  }
}
