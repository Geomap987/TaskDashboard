import { existsSync, mkdirSync, rmSync } from "node:fs"
import { dirname, resolve } from "node:path"

import BetterSqlite3 from "better-sqlite3"

import { validateDatabaseIntegrity } from "./integrity.js"

function resolveFilePath(path: string): string {
  if (path.trim() === "" || path === ":memory:") {
    throw new Error("A file-backed SQLite database path is required")
  }
  return resolve(path)
}

export function verifyDatabaseBackup(databasePath: string): string {
  const resolvedPath = resolveFilePath(databasePath)
  if (!existsSync(resolvedPath)) {
    throw new Error(`Database backup does not exist: ${resolvedPath}`)
  }

  const sqlite = new BetterSqlite3(resolvedPath, {
    readonly: true,
    fileMustExist: true,
  })
  try {
    sqlite.pragma("foreign_keys = ON")
    sqlite.pragma("busy_timeout = 5000")
    validateDatabaseIntegrity(sqlite, { requireAccessCode: true })
    return resolvedPath
  } finally {
    sqlite.close()
  }
}

export async function createVerifiedDatabaseBackup(
  sourcePath: string,
  destinationPath: string,
): Promise<string> {
  const resolvedSource = resolveFilePath(sourcePath)
  const resolvedDestination = resolveFilePath(destinationPath)
  if (resolvedSource === resolvedDestination) {
    throw new Error("The backup destination must differ from the live database")
  }
  if (!existsSync(resolvedSource)) {
    throw new Error(`Source database does not exist: ${resolvedSource}`)
  }
  if (existsSync(resolvedDestination)) {
    throw new Error(`Backup destination already exists: ${resolvedDestination}`)
  }

  mkdirSync(dirname(resolvedDestination), { recursive: true })
  const sqlite = new BetterSqlite3(resolvedSource, {
    readonly: true,
    fileMustExist: true,
  })
  try {
    sqlite.pragma("busy_timeout = 5000")
    await sqlite.backup(resolvedDestination)
    verifyDatabaseBackup(resolvedDestination)
    return resolvedDestination
  } catch (error) {
    rmSync(resolvedDestination, { force: true })
    throw error
  } finally {
    sqlite.close()
  }
}
