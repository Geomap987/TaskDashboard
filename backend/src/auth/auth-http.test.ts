import { afterEach, describe, expect, it } from "vitest"

import { createApp } from "../app.js"
import type { AppConfig } from "../config.js"
import { initializeDatabase, type DatabaseContext } from "../database/database.js"
import { initializeAccessCode, rotateAccessCode } from "./access-code.js"
import { AuthService } from "./auth-service.js"
import { createSession, SESSION_COOKIE_NAME } from "./session.js"
import { BoardService } from "../board/board-service.js"

const ACCESS_CODE = "our shared family code"
const config: AppConfig = {
  host: "127.0.0.1",
  port: 3000,
  nodeEnvironment: "test",
  bodyLimitBytes: 32 * 1_024,
  logLevel: "silent",
  databasePath: ":memory:",
  appOrigin: "http://localhost:3000",
  cookieSecure: false,
  initialAccessCode: undefined,
}

const openTestApps: Array<{
  app: ReturnType<typeof createApp>
  database: DatabaseContext
}> = []

async function buildTestApp(overrides: Partial<AppConfig> = {}) {
  const database = initializeDatabase({ databasePath: ":memory:" })
  await initializeAccessCode(database.sqlite, ACCESS_CODE)
  const app = createApp(
    { ...config, ...overrides },
    new AuthService(database.sqlite),
    new BoardService(database.db),
  )
  openTestApps.push({ app, database })
  return { app, database }
}

function cookiePair(setCookie: string | string[] | undefined): string {
  const value = Array.isArray(setCookie) ? setCookie[0] : setCookie
  if (value === undefined) throw new Error("Expected a Set-Cookie header")
  return value.split(";", 1)[0]!
}

afterEach(async () => {
  await Promise.all(
    openTestApps.splice(0).map(async ({ app, database }) => {
      await app.close()
      database.close()
    }),
  )
})

describe("shared access-code HTTP authentication", () => {
  it("signs in, reports session status, protects board data, and signs out", async () => {
    const { app } = await buildTestApp()

    const anonymousPage = await app.inject({ method: "GET", url: "/api/board" })
    expect(anonymousPage.statusCode).toBe(401)

    const signedOutStatus = await app.inject({
      method: "GET",
      url: "/api/auth/session",
    })
    expect(signedOutStatus.json()).toEqual({ authenticated: false })

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: config.appOrigin },
      payload: { accessCode: ACCESS_CODE },
    })
    expect(login.statusCode).toBe(200)
    expect(login.json()).toEqual({ authenticated: true })
    expect(login.headers["set-cookie"]).toContain(`${SESSION_COOKIE_NAME}=`)
    expect(login.headers["set-cookie"]).toContain("HttpOnly")
    expect(login.headers["set-cookie"]).toContain("SameSite=Strict")
    expect(login.headers["set-cookie"]).toContain("Path=/")
    expect(login.headers["set-cookie"]).not.toContain("Secure")
    const cookie = cookiePair(login.headers["set-cookie"])

    const page = await app.inject({
      method: "GET",
      url: "/api/board",
      headers: { cookie },
    })
    expect(page.statusCode).toBe(200)

    const signedInStatus = await app.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: { cookie },
    })
    expect(signedInStatus.json()).toEqual({ authenticated: true })

    const logout = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie, origin: config.appOrigin },
    })
    expect(logout.statusCode).toBe(204)
    expect(logout.headers["set-cookie"]).toContain(`${SESSION_COOKIE_NAME}=`)

    const pageAfterLogout = await app.inject({
      method: "GET",
      url: "/api/board",
      headers: { cookie },
    })
    expect(pageAfterLogout.statusCode).toBe(401)
  })

  it("uses a Secure cookie in production", async () => {
    const appOrigin = "https://family.example"
    const { app } = await buildTestApp({
      nodeEnvironment: "production",
      appOrigin,
      cookieSecure: true,
    })

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: appOrigin },
      payload: { accessCode: ACCESS_CODE },
    })

    expect(login.statusCode).toBe(200)
    expect(login.headers["set-cookie"]).toContain("Secure")
    expect(login.headers["set-cookie"]).toContain("HttpOnly")
    expect(login.headers["set-cookie"]).toContain("SameSite=Strict")
  })

  it("returns the same safe failure for missing and incorrect codes", async () => {
    const { app } = await buildTestApp()
    const expected = {
      error: {
        code: "AUTHENTICATION_FAILED",
        message: "Authentication failed.",
      },
    }

    const missing = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: config.appOrigin },
      payload: {},
    })
    const incorrect = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: config.appOrigin },
      payload: { accessCode: "incorrect family code" },
    })

    expect(missing.statusCode).toBe(401)
    expect(incorrect.statusCode).toBe(401)
    expect(missing.json()).toEqual(expected)
    expect(incorrect.json()).toEqual(expected)
    expect(missing.body).not.toContain(ACCESS_CODE)
    expect(incorrect.body).not.toContain("incorrect family code")
    expect(incorrect.body).not.toContain("argon2")
  })

  it("counts failed attempts but does not count successful sign-ins", async () => {
    const { app } = await buildTestApp()

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const success = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { origin: config.appOrigin },
        payload: { accessCode: ACCESS_CODE },
      })
      expect(success.statusCode).toBe(200)
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failure = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        headers: { origin: config.appOrigin },
        payload: { accessCode: "incorrect family code" },
      })
      expect(failure.statusCode).toBe(401)
    }

    const limited = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: config.appOrigin },
      payload: { accessCode: "incorrect family code" },
    })
    expect(limited.statusCode).toBe(429)
    expect(limited.json()).toEqual({
      error: {
        code: "TOO_MANY_REQUESTS",
        message: "Too many authentication attempts. Try again later.",
      },
    })
  })

  it("rejects cross-origin requests and state changes without an origin", async () => {
    const { app } = await buildTestApp()

    const crossOrigin = await app.inject({
      method: "GET",
      url: "/api/auth/session",
      headers: { origin: "https://attacker.example" },
    })
    expect(crossOrigin.statusCode).toBe(403)
    expect(crossOrigin.json()).toEqual({
      error: {
        code: "ORIGIN_NOT_ALLOWED",
        message: "Request origin is not allowed.",
      },
    })

    const missingOrigin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { accessCode: ACCESS_CODE },
    })
    expect(missingOrigin.statusCode).toBe(403)
    expect(missingOrigin.json()).toEqual({
      error: {
        code: "ORIGIN_REQUIRED",
        message: "A same-origin request is required.",
      },
    })
  })

  it("expires old sessions and invalidates active sessions after rotation", async () => {
    const { app, database } = await buildTestApp()
    const expired = createSession(database.sqlite, 1)
    const active = createSession(database.sqlite)

    const expiredPage = await app.inject({
      method: "GET",
      url: "/api/board",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${expired.token}` },
    })
    expect(expiredPage.statusCode).toBe(401)

    const activePage = await app.inject({
      method: "GET",
      url: "/api/board",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${active.token}` },
    })
    expect(activePage.statusCode).toBe(200)

    await rotateAccessCode(
      database.sqlite,
      ACCESS_CODE,
      "our replacement family code",
    )
    const invalidatedPage = await app.inject({
      method: "GET",
      url: "/api/board",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${active.token}` },
    })
    expect(invalidatedPage.statusCode).toBe(401)
  })
})
