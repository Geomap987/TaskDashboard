import { createHash, randomBytes } from "node:crypto"

import type Database from "better-sqlite3"

import { UNKNOWN_DEVICE_LABEL } from "./device-label.js"

export const SESSION_COOKIE_NAME = "family_board_session"
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60
export const MAX_ACTIVE_SESSIONS = 25
export const LAST_SEEN_UPDATE_INTERVAL_MS = 60_000
const SESSION_TOKEN_BYTES = 32
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

export interface CreatedSession {
  token: string
  expiresAt: number
}

export interface SessionSummary {
  id: string
  deviceLabel: string
  createdAt: number
  lastSeenAt: number
  expiresAt: number
  current: boolean
}

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/

// A public identifier derived from the stored hash. It lets a signed-in device
// refer to other sessions without ever learning their secret cookie tokens.
function publicSessionId(tokenHash: Buffer): string {
  return tokenHash.subarray(0, 16).toString("base64url")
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
  deviceLabel: string = UNKNOWN_DEVICE_LABEL,
): CreatedSession {
  sqlite.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now)
  // Keep the table bounded: the least recently active sessions make room.
  sqlite
    .prepare(
      `DELETE FROM sessions WHERE token_hash IN (
         SELECT token_hash FROM sessions
         ORDER BY max(last_seen_at, created_at) DESC
         LIMIT -1 OFFSET ?
       )`,
    )
    .run(MAX_ACTIVE_SESSIONS - 1)
  const expiresAt = now + SESSION_TTL_SECONDS * 1_000

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rawToken = randomBytes(SESSION_TOKEN_BYTES)
    const tokenHash = hashSessionToken(rawToken)
    try {
      sqlite
        .prepare(
          "INSERT INTO sessions (token_hash, created_at, expires_at, device_label, last_seen_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(tokenHash, now, expiresAt, deviceLabel, now)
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
    .prepare(
      "SELECT expires_at AS expiresAt, last_seen_at AS lastSeenAt FROM sessions WHERE token_hash = ?",
    )
    .get(tokenHash) as { expiresAt: number; lastSeenAt: number } | undefined
  if (session === undefined) return false
  if (session.expiresAt <= now) {
    sqlite.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash)
    return false
  }
  // Throttled so ordinary requests do not turn into a write each.
  if (now - session.lastSeenAt >= LAST_SEEN_UPDATE_INTERVAL_MS) {
    sqlite
      .prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?")
      .run(now, tokenHash)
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

export function listSessions(
  sqlite: Database.Database,
  currentToken: string | undefined,
  now: number = Date.now(),
): SessionSummary[] {
  const currentRaw =
    currentToken === undefined ? undefined : decodeSessionToken(currentToken)
  const currentHash =
    currentRaw === undefined ? undefined : hashSessionToken(currentRaw)

  const rows = sqlite
    .prepare(
      `SELECT token_hash AS tokenHash, device_label AS deviceLabel,
              created_at AS createdAt, last_seen_at AS lastSeenAt,
              expires_at AS expiresAt
         FROM sessions WHERE expires_at > ?
         ORDER BY max(last_seen_at, created_at) DESC, created_at DESC`,
    )
    .all(now) as Array<{
    tokenHash: Buffer
    deviceLabel: string
    createdAt: number
    lastSeenAt: number
    expiresAt: number
  }>

  return rows.map((row) => ({
    id: publicSessionId(row.tokenHash),
    deviceLabel: row.deviceLabel,
    createdAt: row.createdAt,
    lastSeenAt: Math.max(row.lastSeenAt, row.createdAt),
    expiresAt: row.expiresAt,
    current: currentHash !== undefined && row.tokenHash.equals(currentHash),
  }))
}

/** Revokes one session by its public id. Returns false when none matched. */
export function deleteSessionById(
  sqlite: Database.Database,
  sessionId: string,
): boolean {
  if (!SESSION_ID_PATTERN.test(sessionId)) return false
  const rows = sqlite
    .prepare("SELECT token_hash AS tokenHash FROM sessions")
    .all() as Array<{ tokenHash: Buffer }>
  const match = rows.find((row) => publicSessionId(row.tokenHash) === sessionId)
  if (match === undefined) return false
  return (
    sqlite
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run(match.tokenHash).changes > 0
  )
}

/** Signs out every device except the one holding currentToken. */
export function deleteOtherSessions(
  sqlite: Database.Database,
  currentToken: string | undefined,
): number {
  const currentRaw =
    currentToken === undefined ? undefined : decodeSessionToken(currentToken)
  if (currentRaw === undefined) return 0
  return sqlite
    .prepare("DELETE FROM sessions WHERE token_hash != ?")
    .run(hashSessionToken(currentRaw)).changes
}
