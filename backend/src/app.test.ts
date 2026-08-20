import { afterEach, describe, expect, it } from "vitest"

import { createApp } from "./app.js"
import { AuthService } from "./auth/auth-service.js"
import { createSession, SESSION_COOKIE_NAME } from "./auth/session.js"
import { BoardService } from "./board/board-service.js"
import type { AppConfig } from "./config.js"
import {
  initializeDatabase,
  type DatabaseContext,
} from "./database/database.js"

const config: AppConfig = {
  host: "127.0.0.1",
  port: 3000,
  nodeEnvironment: "test",
  bodyLimitBytes: 1_024,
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

function buildTestApp(overrides: Partial<AppConfig> = {}) {
  const database = initializeDatabase({ databasePath: ":memory:" })
  const app = createApp(
    { ...config, ...overrides },
    new AuthService(database.sqlite),
    new BoardService(database.db),
  )
  openTestApps.push({ app, database })
  return { app, database }
}

afterEach(async () => {
  await Promise.all(
    openTestApps.splice(0).map(async ({ app, database }) => {
      await app.close()
      database.close()
    }),
  )
})

describe("Family Board server", () => {
  it("reports health without internal details", async () => {
    const { app } = buildTestApp()
    const response = await app.inject({
      method: "GET",
      url: "/api/health",
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers["cache-control"]).toBe("no-store")
    expect(response.json()).toEqual({ status: "ok" })
  })

  it("serves the temporary scaffolding page", async () => {
    const { app, database } = buildTestApp()
    const session = createSession(database.sqlite)
    const response = await app.inject({
      method: "GET",
      url: "/",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${session.token}` },
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers["content-type"]).toContain("text/html")
    expect(response.body).toContain("Black cat is sleeping on the couch")
  })

  it("returns a consistent not-found response", async () => {
    const { app, database } = buildTestApp()
    const session = createSession(database.sqlite)
    const response = await app.inject({
      method: "GET",
      url: "/missing",
      headers: { cookie: `${SESSION_COOKIE_NAME}=${session.token}` },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    })
  })

  it("rejects request bodies over the configured limit", async () => {
    const { app, database } = buildTestApp()
    const session = createSession(database.sqlite)
    app.post("/test-body-limit", async () => ({ status: "ok" }))

    const response = await app.inject({
      method: "POST",
      url: "/test-body-limit",
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
        origin: config.appOrigin,
      },
      payload: { value: "x".repeat(2_000) },
    })

    expect(response.statusCode).toBe(413)
    expect(response.json()).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "The request body is too large.",
      },
    })
  })
})
