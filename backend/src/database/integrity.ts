import type Database from "better-sqlite3"

import {
  canonicalizeColumnName,
  canonicalizeTaskDetails,
  canonicalizeTaskTitle,
  columnNameComparisonKey,
  countUnicodeCodePoints,
} from "../domain/validation.js"

const APPLICATION_TABLES = [
  "app_metadata",
  "boards",
  "board_columns",
  "tasks",
  "access_codes",
  "sessions",
] as const

export class DatabaseIntegrityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DatabaseIntegrityError"
  }
}

function requireIntegrity(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new DatabaseIntegrityError(message)
  }
}

function validateStrictTables(sqlite: Database.Database): void {
  const rows = sqlite.prepare("PRAGMA table_list").all() as Array<{
    name: string
    strict: number
  }>
  const strictByName = new Map(rows.map((row) => [row.name, row.strict]))
  for (const tableName of APPLICATION_TABLES) {
    requireIntegrity(strictByName.get(tableName) === 1, `${tableName} must be a STRICT table`)
  }
}

export interface DatabaseIntegrityOptions {
  requireAccessCode?: boolean
}

export function validateDatabaseIntegrity(
  sqlite: Database.Database,
  options: DatabaseIntegrityOptions = {},
): void {
  const quickCheck = sqlite.pragma("quick_check") as Array<{ quick_check: string }>
  requireIntegrity(
    quickCheck.length === 1 && quickCheck[0]?.quick_check === "ok",
    "SQLite quick_check failed",
  )

  const foreignKeyErrors = sqlite.pragma("foreign_key_check") as unknown[]
  requireIntegrity(foreignKeyErrors.length === 0, "SQLite foreign_key_check failed")
  validateStrictTables(sqlite)

  const metadataRows = sqlite
    .prepare("SELECT id, initialized_at AS initializedAt FROM app_metadata")
    .all() as Array<{ id: number; initializedAt: number }>
  requireIntegrity(
    metadataRows.length === 1 &&
      metadataRows[0]?.id === 1 &&
      metadataRows[0].initializedAt > 0,
    "app_metadata must contain one valid singleton row",
  )

  const boardRows = sqlite
    .prepare(
      "SELECT id, version, created_at AS createdAt, updated_at AS updatedAt FROM boards",
    )
    .all() as Array<{ id: number; version: number; createdAt: number; updatedAt: number }>
  const board = boardRows[0]
  requireIntegrity(
    boardRows.length === 1 &&
      board?.id === 1 &&
      board.version >= 1 &&
      board.createdAt > 0 &&
      board.updatedAt >= board.createdAt,
    "boards must contain one valid singleton row",
  )

  const columns = sqlite
    .prepare(
      "SELECT id, board_id AS boardId, name, position FROM board_columns ORDER BY position",
    )
    .all() as Array<{ id: string; boardId: number; name: string; position: number }>
  requireIntegrity(columns.length === 4, "The board must contain exactly four columns")

  const columnIds = new Set<string>()
  const columnNameKeys = new Set<string>()
  for (const [expectedPosition, column] of columns.entries()) {
    requireIntegrity(column.boardId === 1, "Every column must belong to board 1")
    requireIntegrity(column.position === expectedPosition, "Column positions must be exactly 0 through 3")
    requireIntegrity(
      countUnicodeCodePoints(column.id) >= 1 &&
        countUnicodeCodePoints(column.id) <= 100 &&
        !column.id.includes("\0"),
      "Column IDs must satisfy the schema limits",
    )

    let canonicalName: string
    try {
      canonicalName = canonicalizeColumnName(column.name)
    } catch {
      throw new DatabaseIntegrityError("Column names must satisfy canonical text rules")
    }
    requireIntegrity(canonicalName === column.name, "Column names must already be canonical")
    const nameKey = columnNameComparisonKey(canonicalName)
    requireIntegrity(!columnNameKeys.has(nameKey), "Column names must be unique without regard to case")
    columnNameKeys.add(nameKey)
    columnIds.add(column.id)
  }

  const taskRows = sqlite
    .prepare(
      "SELECT id, column_id AS columnId, title, details, position, created_at AS createdAt, updated_at AS updatedAt FROM tasks ORDER BY column_id, position, id",
    )
    .all() as Array<{
      id: string
      columnId: string
      title: string
      details: string
      position: number
      createdAt: number
      updatedAt: number
    }>

  const nextPositionByColumn = new Map([...columnIds].map((columnId) => [columnId, 0]))
  for (const task of taskRows) {
    requireIntegrity(columnIds.has(task.columnId), "Every task must belong to a board column")
    requireIntegrity(
      countUnicodeCodePoints(task.id) >= 1 &&
        countUnicodeCodePoints(task.id) <= 100 &&
        !task.id.includes("\0"),
      "Task IDs must satisfy the schema limits",
    )

    let canonicalTitle: string
    let canonicalDetails: string
    try {
      canonicalTitle = canonicalizeTaskTitle(task.title)
      canonicalDetails = canonicalizeTaskDetails(task.details)
    } catch {
      throw new DatabaseIntegrityError("Task text must satisfy canonical text rules")
    }
    requireIntegrity(
      canonicalTitle === task.title && canonicalDetails === task.details,
      "Task text must already be canonical",
    )
    requireIntegrity(
      task.createdAt > 0 && task.updatedAt >= task.createdAt,
      "Task timestamps must be ordered",
    )

    const expectedPosition = nextPositionByColumn.get(task.columnId)
    requireIntegrity(
      expectedPosition !== undefined && task.position === expectedPosition,
      `Task positions in column ${task.columnId} must be contiguous`,
    )
    nextPositionByColumn.set(task.columnId, expectedPosition + 1)
  }

  const accessCodeRows = sqlite
    .prepare(
      "SELECT id, hash, created_at AS createdAt, updated_at AS updatedAt FROM access_codes",
    )
    .all() as Array<{ id: number; hash: string; createdAt: number; updatedAt: number }>
  requireIntegrity(
    options.requireAccessCode
      ? accessCodeRows.length === 1
      : accessCodeRows.length <= 1,
    options.requireAccessCode
      ? "access_codes must contain one valid singleton row"
      : "access_codes may contain at most one row",
  )
  const accessCode = accessCodeRows[0]
  if (accessCode !== undefined) {
    requireIntegrity(
      accessCode.id === 1 &&
        accessCode.hash.startsWith("$argon2id$") &&
        !accessCode.hash.includes("\0") &&
        accessCode.createdAt > 0 &&
        accessCode.updatedAt >= accessCode.createdAt,
      "The access-code row must contain one valid Argon2id hash",
    )
  }

  const invalidSessionCount = sqlite
    .prepare(
      "SELECT count(*) AS count FROM sessions WHERE length(token_hash) != 32 OR created_at <= 0 OR expires_at <= created_at",
    )
    .get() as { count: number }
  requireIntegrity(invalidSessionCount.count === 0, "Session rows must satisfy hash and time rules")
}
