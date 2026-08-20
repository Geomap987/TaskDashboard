import { afterEach, describe, expect, it } from "vitest"

import { initializeDatabase, type DatabaseContext } from "../database/database.js"
import {
  createSession,
  deleteExpiredSessions,
  deleteSession,
  SESSION_TTL_SECONDS,
  sessionIsValid,
} from "./session.js"

const openDatabases: DatabaseContext[] = []

function openDatabase(): DatabaseContext {
  const database = initializeDatabase({ databasePath: ":memory:" })
  openDatabases.push(database)
  return database
}

afterEach(() => {
  for (const database of openDatabases.splice(0)) {
    database.close()
  }
})

describe("opaque server sessions", () => {
  it("returns a high-entropy token while storing only its SHA-256 hash", () => {
    const { sqlite } = openDatabase()
    const now = 1_700_000_000_000
    const session = createSession(sqlite, now)
    const stored = sqlite
      .prepare("SELECT token_hash AS tokenHash, created_at AS createdAt, expires_at AS expiresAt FROM sessions")
      .get() as { tokenHash: Buffer; createdAt: number; expiresAt: number }

    expect(session.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(stored.tokenHash).toBeInstanceOf(Buffer)
    expect(stored.tokenHash).toHaveLength(32)
    expect(stored.tokenHash.equals(Buffer.from(session.token, "base64url"))).toBe(false)
    expect(stored.createdAt).toBe(now)
    expect(stored.expiresAt).toBe(now + SESSION_TTL_SECONDS * 1_000)
    expect(session.expiresAt).toBe(stored.expiresAt)
  })

  it("rejects malformed and expired tokens and removes expired rows", () => {
    const { sqlite } = openDatabase()
    const session = createSession(sqlite, 100)

    expect(sessionIsValid(sqlite, "not-a-valid-token", 200)).toBe(false)
    expect(sessionIsValid(sqlite, session.token, session.expiresAt - 1)).toBe(true)
    expect(sessionIsValid(sqlite, session.token, session.expiresAt)).toBe(false)
    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM sessions").get() as {
        count: number
      }).count,
    ).toBe(0)
  })

  it("supports sign-out and bulk expiry cleanup", () => {
    const { sqlite } = openDatabase()
    const first = createSession(sqlite, 100)
    const second = createSession(sqlite, 200)

    deleteSession(sqlite, first.token)
    expect(sessionIsValid(sqlite, first.token, 300)).toBe(false)
    expect(sessionIsValid(sqlite, second.token, 300)).toBe(true)
    expect(deleteExpiredSessions(sqlite, second.expiresAt)).toBe(1)
  })
})
