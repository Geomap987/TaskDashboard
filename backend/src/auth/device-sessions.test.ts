import { afterEach, describe, expect, it } from "vitest"

import { createApp } from "../app.js"
import type { AppConfig } from "../config.js"
import { initializeDatabase, type DatabaseContext } from "../database/database.js"
import { BoardService } from "../board/board-service.js"
import { initializeAccessCode } from "./access-code.js"
import { AuthService } from "./auth-service.js"
import { describeDevice } from "./device-label.js"
import {
  createSession,
  deleteOtherSessions,
  deleteSessionById,
  LAST_SEEN_UPDATE_INTERVAL_MS,
  listSessions,
  MAX_ACTIVE_SESSIONS,
  sessionIsValid,
} from "./session.js"

const ACCESS_CODE = "our shared family code"
const ORIGIN = "http://localhost:3000"
const config: AppConfig = {
  host: "127.0.0.1",
  port: 3000,
  nodeEnvironment: "test",
  bodyLimitBytes: 32 * 1_024,
  logLevel: "silent",
  databasePath: ":memory:",
  appOrigin: ORIGIN,
  cookieSecure: false,
  initialAccessCode: undefined,
}

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

type TestApp = ReturnType<typeof createApp>
const open: Array<{ app: TestApp; database: DatabaseContext }> = []

function buildDatabaseOnly(): DatabaseContext {
  const database = initializeDatabase({ databasePath: ":memory:" })
  open.push({
    app: createApp(config, new AuthService(database.sqlite), new BoardService(database.db)),
    database,
  })
  return database
}

async function buildApp() {
  const database = initializeDatabase({ databasePath: ":memory:" })
  await initializeAccessCode(database.sqlite, ACCESS_CODE)
  const app = createApp(config, new AuthService(database.sqlite), new BoardService(database.db))
  open.push({ app, database })
  return { app, database }
}

async function login(app: TestApp, userAgent: string) {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: ORIGIN, "user-agent": userAgent },
    payload: { accessCode: ACCESS_CODE },
  })
  expect(response.statusCode).toBe(200)
  const header = response.headers["set-cookie"]
  return (Array.isArray(header) ? header[0] : header)!.split(";", 1)[0]!
}

async function status(app: TestApp, cookie: string): Promise<number> {
  return (await app.inject({ method: "GET", url: "/api/board", headers: { cookie } }))
    .statusCode
}

afterEach(async () => {
  for (const { app, database } of open.splice(0)) {
    await app.close()
    database.close()
  }
})

describe("device labels", () => {
  it("reduces a User-Agent to a coarse browser and system name", () => {
    expect(describeDevice(CHROME_WINDOWS)).toBe("Chrome on Windows")
    expect(describeDevice(SAFARI_IPHONE)).toBe("Safari on iPhone")
    expect(describeDevice("curl/8.0")).toBe("Unknown device")
    expect(describeDevice(undefined)).toBe("Unknown device")
  })
})

describe("session store for several devices", () => {
  it("keeps independent sessions, marks the current one, and tracks activity", () => {
    const { sqlite } = buildDatabaseOnly()
    const phone = createSession(sqlite, 1_000, "Safari on iPhone")
    const laptop = createSession(sqlite, 2_000, "Chrome on Windows")

    const listed = listSessions(sqlite, laptop.token, 3_000)
    expect(listed.map((item) => item.deviceLabel)).toEqual([
      "Chrome on Windows",
      "Safari on iPhone",
    ])
    expect(listed.map((item) => item.current)).toEqual([true, false])
    expect(JSON.stringify(listed)).not.toContain(phone.token)

    const later = 2_000 + LAST_SEEN_UPDATE_INTERVAL_MS + 1
    expect(sessionIsValid(sqlite, phone.token, later)).toBe(true)
    const refreshed = listSessions(sqlite, phone.token, later)
    expect(refreshed[0]?.deviceLabel).toBe("Safari on iPhone")
    expect(refreshed[0]?.lastSeenAt).toBe(later)
  })

  it("revokes one session by public id and all others", () => {
    const { sqlite } = buildDatabaseOnly()
    const first = createSession(sqlite, 1_000, "One")
    const second = createSession(sqlite, 2_000, "Two")
    const third = createSession(sqlite, 3_000, "Three")

    const secondId = listSessions(sqlite, undefined, 4_000).find(
      (item) => item.deviceLabel === "Two",
    )!.id
    expect(deleteSessionById(sqlite, "short")).toBe(false)
    expect(deleteSessionById(sqlite, secondId)).toBe(true)
    expect(deleteSessionById(sqlite, secondId)).toBe(false)
    expect(sessionIsValid(sqlite, second.token, 4_000)).toBe(false)

    expect(deleteOtherSessions(sqlite, third.token)).toBe(1)
    expect(sessionIsValid(sqlite, first.token, 4_000)).toBe(false)
    expect(sessionIsValid(sqlite, third.token, 4_000)).toBe(true)
    expect(deleteOtherSessions(sqlite, undefined)).toBe(0)
  })

  it("caps stored sessions by dropping the least recently active", () => {
    const { sqlite } = buildDatabaseOnly()
    const tokens = Array.from({ length: MAX_ACTIVE_SESSIONS + 3 }, (_, index) =>
      createSession(sqlite, 1_000 + index, `Device ${index}`),
    )
    expect(listSessions(sqlite, undefined, 5_000)).toHaveLength(MAX_ACTIVE_SESSIONS)
    expect(sessionIsValid(sqlite, tokens[0]!.token, 5_000)).toBe(false)
    expect(sessionIsValid(sqlite, tokens.at(-1)!.token, 5_000)).toBe(true)
  })
})

describe("device session HTTP API", () => {
  it("lists devices, revokes another device, and signs out all others", async () => {
    const { app } = await buildApp()
    const laptop = await login(app, CHROME_WINDOWS)
    const phone = await login(app, SAFARI_IPHONE)
    const tablet = await login(app, SAFARI_IPHONE)

    const anonymous = await app.inject({ method: "GET", url: "/api/auth/sessions" })
    expect(anonymous.statusCode).toBe(401)

    const listing = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { cookie: laptop },
    })
    const sessions = listing.json().sessions as Array<{
      id: string
      deviceLabel: string
      current: boolean
    }>
    expect(sessions).toHaveLength(3)
    expect(sessions.filter((item) => item.current)).toHaveLength(1)
    expect(sessions.find((item) => item.current)?.deviceLabel).toBe("Chrome on Windows")

    const noOrigin = await app.inject({
      method: "DELETE",
      url: `/api/auth/sessions/${sessions[0]!.id}`,
      headers: { cookie: laptop },
    })
    expect(noOrigin.statusCode).toBe(403)

    const phoneListing = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { cookie: phone },
    })
    const phoneId = (
      phoneListing.json().sessions as Array<{ id: string; current: boolean }>
    ).find((item) => item.current)!.id
    const revoke = await app.inject({
      method: "DELETE",
      url: `/api/auth/sessions/${phoneId}`,
      headers: { cookie: laptop, origin: ORIGIN },
    })
    expect(revoke.statusCode).toBe(204)
    expect(await status(app, phone)).toBe(401)
    expect(await status(app, laptop)).toBe(200)

    const missing = await app.inject({
      method: "DELETE",
      url: `/api/auth/sessions/${phoneId}`,
      headers: { cookie: laptop, origin: ORIGIN },
    })
    expect(missing.statusCode).toBe(404)

    const others = await app.inject({
      method: "POST",
      url: "/api/auth/sessions/revoke-others",
      headers: { cookie: laptop, origin: ORIGIN },
    })
    expect(others.json()).toEqual({ revokedCount: 1 })
    expect(await status(app, tablet)).toBe(401)
    expect(await status(app, laptop)).toBe(200)
  })

  it("clears the cookie when a device revokes itself", async () => {
    const { app } = await buildApp()
    const cookie = await login(app, CHROME_WINDOWS)
    const listing = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { cookie },
    })
    const id = (listing.json().sessions as Array<{ id: string }>)[0]!.id

    const revoke = await app.inject({
      method: "DELETE",
      url: `/api/auth/sessions/${id}`,
      headers: { cookie, origin: ORIGIN },
    })
    expect(revoke.statusCode).toBe(204)
    expect(String(revoke.headers["set-cookie"])).toContain("family_board_session=;")
    expect(await status(app, cookie)).toBe(401)
  })
})
