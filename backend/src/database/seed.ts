import type Database from "better-sqlite3"

import { SEED_COLUMNS } from "./seed-data.js"

const APPLICATION_TABLES = [
  "app_metadata",
  "boards",
  "board_columns",
  "tasks",
  "access_codes",
  "sessions",
] as const

function countRows(sqlite: Database.Database, tableName: (typeof APPLICATION_TABLES)[number]): number {
  const row = sqlite.prepare(`SELECT count(*) AS count FROM ${tableName}`).get() as {
    count: number
  }
  return row.count
}

export function seedDatabaseIfNeeded(
  sqlite: Database.Database,
  now: number = Date.now(),
): boolean {
  const seed = sqlite.transaction(() => {
    const marker = sqlite.prepare("SELECT id FROM app_metadata WHERE id = 1").get()
    if (marker !== undefined) {
      return false
    }

    const populatedTables = APPLICATION_TABLES.filter(
      (tableName) => countRows(sqlite, tableName) !== 0,
    )
    if (populatedTables.length > 0) {
      throw new Error(
        `Cannot seed a database without an initialization marker because these tables already contain data: ${populatedTables.join(", ")}`,
      )
    }

    sqlite
      .prepare(
        "INSERT INTO boards (id, version, created_at, updated_at) VALUES (?, ?, ?, ?)",
      )
      .run(1, 1, now, now)

    const insertColumn = sqlite.prepare(
      "INSERT INTO board_columns (id, board_id, name, position) VALUES (?, ?, ?, ?)",
    )
    const insertTask = sqlite.prepare(
      "INSERT INTO tasks (id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )

    for (const [columnPosition, column] of SEED_COLUMNS.entries()) {
      insertColumn.run(column.id, 1, column.name, columnPosition)
      for (const [taskPosition, task] of column.tasks.entries()) {
        insertTask.run(
          task.id,
          column.id,
          task.title,
          task.details,
          taskPosition,
          now,
          now,
        )
      }
    }

    sqlite
      .prepare("INSERT INTO app_metadata (id, initialized_at) VALUES (?, ?)")
      .run(1, now)

    return true
  })

  return seed.immediate()
}
