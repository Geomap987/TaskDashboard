import type Database from "better-sqlite3"
import * as argon2 from "argon2"

import { countUnicodeCodePoints } from "../domain/validation.js"

export const ACCESS_CODE_MIN_CODE_POINTS = 12
export const ACCESS_CODE_MAX_CODE_POINTS = 128

interface StoredAccessCode {
  hash: string
  createdAt: number
  updatedAt: number
}

function readStoredAccessCode(sqlite: Database.Database): StoredAccessCode | undefined {
  return sqlite
    .prepare(
      "SELECT hash, created_at AS createdAt, updated_at AS updatedAt FROM access_codes WHERE id = 1",
    )
    .get() as StoredAccessCode | undefined
}

export function validateAccessCode(accessCode: unknown): asserts accessCode is string {
  if (typeof accessCode !== "string") {
    throw new Error("Access code must be a string")
  }
  if (accessCode.includes("\0")) {
    throw new Error("Access code must not contain U+0000")
  }

  const length = countUnicodeCodePoints(accessCode)
  if (length < ACCESS_CODE_MIN_CODE_POINTS || length > ACCESS_CODE_MAX_CODE_POINTS) {
    throw new Error(
      `Access code must contain between ${ACCESS_CODE_MIN_CODE_POINTS} and ${ACCESS_CODE_MAX_CODE_POINTS} Unicode code points`,
    )
  }
}

export async function hashAccessCode(accessCode: string): Promise<string> {
  validateAccessCode(accessCode)
  return argon2.hash(accessCode, { type: argon2.argon2id })
}

export async function verifyAccessCode(
  sqlite: Database.Database,
  accessCode: string,
): Promise<boolean> {
  return (await verifiedAccessCodeHash(sqlite, accessCode)) !== undefined
}

export async function verifiedAccessCodeHash(
  sqlite: Database.Database,
  accessCode: string,
): Promise<string | undefined> {
  const stored = readStoredAccessCode(sqlite)
  if (stored === undefined) return undefined

  try {
    return (await argon2.verify(stored.hash, accessCode)) ? stored.hash : undefined
  } catch {
    return undefined
  }
}

export async function initializeAccessCode(
  sqlite: Database.Database,
  initialAccessCode: string | undefined,
  now: number = Date.now(),
): Promise<"created" | "existing"> {
  if (readStoredAccessCode(sqlite) !== undefined) {
    return "existing"
  }
  if (initialAccessCode === undefined) {
    throw new Error(
      "INITIAL_ACCESS_CODE is required because this database has no access code",
    )
  }

  const hash = await hashAccessCode(initialAccessCode)
  const initialize = sqlite.transaction(() => {
    if (readStoredAccessCode(sqlite) !== undefined) {
      return "existing" as const
    }
    sqlite
      .prepare(
        "INSERT INTO access_codes (id, hash, created_at, updated_at) VALUES (?, ?, ?, ?)",
      )
      .run(1, hash, now, now)
    return "created" as const
  })

  return initialize.immediate()
}

export async function rotateAccessCode(
  sqlite: Database.Database,
  currentAccessCode: string,
  newAccessCode: string,
  now: number = Date.now(),
): Promise<boolean> {
  validateAccessCode(newAccessCode)
  const observed = readStoredAccessCode(sqlite)
  if (observed === undefined) return false

  const currentMatches = await argon2
    .verify(observed.hash, currentAccessCode)
    .catch(() => false)
  if (!currentMatches) return false

  const newHash = await hashAccessCode(newAccessCode)
  const rotate = sqlite.transaction(() => {
    const updatedAt = Math.max(now, observed.updatedAt, observed.createdAt)
    const result = sqlite
      .prepare(
        "UPDATE access_codes SET hash = ?, updated_at = ? WHERE id = 1 AND hash = ?",
      )
      .run(newHash, updatedAt, observed.hash)
    if (result.changes !== 1) return false

    sqlite.prepare("DELETE FROM sessions").run()
    return true
  })

  return rotate.immediate()
}

export async function recoverAccessCode(
  sqlite: Database.Database,
  newAccessCode: string,
  now: number = Date.now(),
): Promise<void> {
  const newHash = await hashAccessCode(newAccessCode)
  const recover = sqlite.transaction(() => {
    const existing = readStoredAccessCode(sqlite)
    if (existing === undefined) {
      sqlite
        .prepare(
          "INSERT INTO access_codes (id, hash, created_at, updated_at) VALUES (?, ?, ?, ?)",
        )
        .run(1, newHash, now, now)
    } else {
      const updatedAt = Math.max(now, existing.updatedAt, existing.createdAt)
      sqlite
        .prepare("UPDATE access_codes SET hash = ?, updated_at = ? WHERE id = 1")
        .run(newHash, updatedAt)
    }
    sqlite.prepare("DELETE FROM sessions").run()
  })

  recover.immediate()
}
