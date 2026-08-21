import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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
const temporaryDirectories: string[] = []

function buildTestApp(
  overrides: Partial<AppConfig> = {},
  frontendRootPath?: string,
) {
  const database = initializeDatabase({ databasePath: ":memory:" })
  const app = createApp(
    { ...config, ...overrides },
    new AuthService(database.sqlite),
    new BoardService(database.db),
    { frontendRootPath },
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
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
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

  it("serves the public production frontend shell and SPA fallback", async () => {
    const frontendRoot = mkdtempSync(join(tmpdir(), "family-board-frontend-"))
    temporaryDirectories.push(frontendRoot)
    writeFileSync(
      join(frontendRoot, "index.html"),
      "<!doctype html><title>Family Board</title><div id=\"root\"></div>",
    )
    const { app } = buildTestApp({}, frontendRoot)
    const response = await app.inject({ method: "GET", url: "/" })
    const fallback = await app.inject({ method: "GET", url: "/family-view" })

    expect(response.statusCode).toBe(200)
    expect(response.headers["content-type"]).toContain("text/html")
    expect(response.headers["cache-control"]).toBe("no-store")
    expect(response.body).toContain("Family Board")
    expect(response.body).not.toContain("Black cat")
    expect(fallback.statusCode).toBe(200)
    expect(fallback.body).toContain("Family Board")
  })

  it("caches hashed assets immutably but never the HTML shell", async () => {
    const frontendRoot = mkdtempSync(join(tmpdir(), "family-board-frontend-"))
    temporaryDirectories.push(frontendRoot)
    mkdirSync(join(frontendRoot, "assets"))
    writeFileSync(join(frontendRoot, "index.html"), "<!doctype html><title>Family Board</title>")
    writeFileSync(join(frontendRoot, "favicon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\" />")
    writeFileSync(join(frontendRoot, "assets", "index-abc123.js"), "export default 1\n")
    const { app } = buildTestApp({}, frontendRoot)

    const shell = await app.inject({ method: "GET", url: "/index.html" })
    const hashedAsset = await app.inject({ method: "GET", url: "/assets/index-abc123.js" })
    const unhashedAsset = await app.inject({ method: "GET", url: "/favicon.svg" })

    expect(shell.statusCode).toBe(200)
    expect(shell.headers["cache-control"]).toBe("no-store")
    expect(hashedAsset.statusCode).toBe(200)
    expect(hashedAsset.headers["cache-control"]).toBe("public, max-age=31536000, immutable")
    expect(unhashedAsset.statusCode).toBe(200)
    expect(unhashedAsset.headers["cache-control"]).toBe("public, max-age=3600")
  })

  it("sends security headers that forbid framing and content sniffing", async () => {
    const { app } = buildTestApp()
    const response = await app.inject({ method: "GET", url: "/api/health" })

    expect(response.headers["x-content-type-options"]).toBe("nosniff")
    expect(response.headers["x-frame-options"]).toBe("DENY")
    expect(response.headers["referrer-policy"]).toBe("same-origin")
    const policy = response.headers["content-security-policy"]
    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("frame-ancestors 'none'")
    // dnd-kit writes drag transforms to the style attribute.
    expect(policy).toContain("style-src 'self' 'unsafe-inline'")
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
