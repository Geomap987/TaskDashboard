import { createHash, randomBytes } from "node:crypto"

import type Database from "better-sqlite3"

export const SESSION_COOKIE_NAME = "family_board_session"
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60
const SESSION_TOKEN_BYTES = 32
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export interface CreatedSession {
  token: string
  expiresAt: number
}

function hashSessionToken(rawToken: Buffer): Buffer {
  return createHash("sha256").update(rawToken).digest()
}

function decodeSessionToken(token: string): Buffer | undefined {
  if (!SESSION_TOKEN_PATTERN.test(token)) return undefined
  const rawToken = Buffer.from(token, "base64url")
  if (
    rawToken.length !== SESSION_TOKEN_BYTES ||
    rawToken.toString("base64url") !== token
  ) {
    return undefined
  }
  return rawToken
}

export function createSession(
  sqlite: Database.Database,
  now: number = Date.now(),
): CreatedSession {
  sqlite.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now)
  const expiresAt = now + SESSION_TTL_SECONDS * 1_000

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rawToken = randomBytes(SESSION_TOKEN_BYTES)
    const tokenHash = hashSessionToken(rawToken)
    try {
      sqlite
        .prepare(
          "INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)",
        )
        .run(tokenHash, now, expiresAt)
      return { token: rawToken.toString("base64url"), expiresAt }
    } catch (error) {
      const isConstraintError =
        error instanceof Error && error.message.includes("UNIQUE constraint failed")
      if (!isConstraintError) throw error
    }
  }

  throw new Error("Could not create a unique session")
}

export function sessionIsValid(
  sqlite: Database.Database,
  token: string | undefined,
  now: number = Date.now(),
): boolean {
  if (token === undefined) return false
  const rawToken = decodeSessionToken(token)
  if (rawToken === undefined) return false

  const tokenHash = hashSessionToken(rawToken)
  const session = sqlite
    .prepare("SELECT expires_at AS expiresAt FROM sessions WHERE token_hash = ?")
    .get(tokenHash) as { expiresAt: number } | undefined
  if (session === undefined) return false
  if (session.expiresAt <= now) {
    sqlite.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash)
    return false
  }
  return true
}

export function deleteSession(
  sqlite: Database.Database,
  token: string | undefined,
): void {
  if (token === undefined) return
  const rawToken = decodeSessionToken(token)
  if (rawToken === undefined) return
  sqlite
    .prepare("DELETE FROM sessions WHERE token_hash = ?")
    .run(hashSessionToken(rawToken))
}

export function deleteExpiredSessions(
  sqlite: Database.Database,
  now: number = Date.now(),
): number {
  return sqlite.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now).changes
}
