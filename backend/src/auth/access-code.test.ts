import { afterEach, describe, expect, it } from "vitest"

import { initializeDatabase, type DatabaseContext } from "../database/database.js"
import { validateDatabaseIntegrity } from "../database/integrity.js"
import {
  initializeAccessCode,
  recoverAccessCode,
  rotateAccessCode,
  validateAccessCode,
  verifiedAccessCodeHash,
  verifyAccessCode,
} from "./access-code.js"
import { createSessionIfAccessCodeUnchanged } from "./auth-service.js"
import { createSession, sessionIsValid } from "./session.js"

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

describe("shared access-code storage", () => {
  it("initializes once and stores only an Argon2id hash", async () => {
    const { sqlite } = openDatabase()
    const accessCode = "  family code stays exact  "

    await expect(initializeAccessCode(sqlite, accessCode, 100)).resolves.toBe(
      "created",
    )
    const stored = sqlite
      .prepare("SELECT hash, created_at AS createdAt, updated_at AS updatedAt FROM access_codes")
      .get() as { hash: string; createdAt: number; updatedAt: number }

    expect(stored).toMatchObject({ createdAt: 100, updatedAt: 100 })
    expect(stored.hash).toMatch(/^\$argon2id\$/)
    expect(stored.hash).not.toContain(accessCode)
    await expect(verifyAccessCode(sqlite, accessCode)).resolves.toBe(true)
    await expect(verifyAccessCode(sqlite, accessCode.trim())).resolves.toBe(false)

    await expect(
      initializeAccessCode(sqlite, "a different deployment secret", 200),
    ).resolves.toBe("existing")
    await expect(verifyAccessCode(sqlite, accessCode)).resolves.toBe(true)
  })

  it("requires the deployment secret only when no access code exists", async () => {
    const { sqlite } = openDatabase()

    expect(() =>
      validateDatabaseIntegrity(sqlite, { requireAccessCode: true }),
    ).toThrow("access_codes must contain one valid singleton row")
    await expect(initializeAccessCode(sqlite, undefined)).rejects.toThrow(
      "INITIAL_ACCESS_CODE is required",
    )
    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM access_codes").get() as {
        count: number
      }).count,
    ).toBe(0)
  })

  it("satisfies authentication-ready startup integrity after initialization", async () => {
    const { sqlite } = openDatabase()

    await initializeAccessCode(sqlite, "our initial family code", 100)

    expect(() =>
      validateDatabaseIntegrity(sqlite, { requireAccessCode: true }),
    ).not.toThrow()
  })

  it("validates Unicode code-point limits without trimming or normalization", () => {
    expect(() => validateAccessCode("😀".repeat(12))).not.toThrow()
    expect(() => validateAccessCode("x".repeat(11))).toThrow("between 12 and 128")
    expect(() => validateAccessCode("x".repeat(129))).toThrow("between 12 and 128")
    expect(() => validateAccessCode(`valid family\0code`)).toThrow("U+0000")
  })
})

describe("access-code rotation and recovery", () => {
  it("requires the current code and invalidates every session on rotation", async () => {
    const { sqlite } = openDatabase()
    await initializeAccessCode(sqlite, "current family code", 100)
    const session = createSession(sqlite, 200)

    await expect(
      rotateAccessCode(sqlite, "incorrect family code", "replacement family code", 300),
    ).resolves.toBe(false)
    expect(sessionIsValid(sqlite, session.token, 250)).toBe(true)

    await expect(
      rotateAccessCode(sqlite, "current family code", "replacement family code", 300),
    ).resolves.toBe(true)
    expect(sessionIsValid(sqlite, session.token, 250)).toBe(false)
    await expect(verifyAccessCode(sqlite, "current family code")).resolves.toBe(false)
    await expect(verifyAccessCode(sqlite, "replacement family code")).resolves.toBe(
      true,
    )
  })

  it("uses a conditional update so concurrent rotations cannot both succeed", async () => {
    const { sqlite } = openDatabase()
    await initializeAccessCode(sqlite, "current family code", 100)

    const results = await Promise.all([
      rotateAccessCode(sqlite, "current family code", "first replacement code", 200),
      rotateAccessCode(sqlite, "current family code", "second replacement code", 200),
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    const firstMatches = await verifyAccessCode(sqlite, "first replacement code")
    const secondMatches = await verifyAccessCode(sqlite, "second replacement code")
    expect(Number(firstMatches) + Number(secondMatches)).toBe(1)
  })

  it("does not create a session if the verified hash changed before insertion", async () => {
    const { sqlite } = openDatabase()
    await initializeAccessCode(sqlite, "current family code", 100)
    const observedHash = await verifiedAccessCodeHash(sqlite, "current family code")
    expect(observedHash).toBeDefined()

    await rotateAccessCode(
      sqlite,
      "current family code",
      "replacement family code",
      200,
    )

    expect(createSessionIfAccessCodeUnchanged(sqlite, observedHash!)).toBeUndefined()
    expect(
      (sqlite.prepare("SELECT count(*) AS count FROM sessions").get() as {
        count: number
      }).count,
    ).toBe(0)
  })

  it("supports explicit deployment recovery and invalidates sessions", async () => {
    const { sqlite } = openDatabase()
    await initializeAccessCode(sqlite, "forgotten family code", 100)
    const session = createSession(sqlite, 200)

    await recoverAccessCode(sqlite, "recovered family code", 300)

    expect(sessionIsValid(sqlite, session.token, 250)).toBe(false)
    await expect(verifyAccessCode(sqlite, "forgotten family code")).resolves.toBe(false)
    await expect(verifyAccessCode(sqlite, "recovered family code")).resolves.toBe(true)
  })
})
