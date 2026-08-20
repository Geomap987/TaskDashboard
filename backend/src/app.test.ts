import { afterEach, describe, expect, it } from "vitest"

import { createApp } from "./app.js"
import type { AppConfig } from "./config.js"

const config: AppConfig = {
  host: "127.0.0.1",
  port: 3000,
  nodeEnvironment: "test",
  bodyLimitBytes: 1_024,
  logLevel: "silent",
  databasePath: ":memory:",
}

const openApps: ReturnType<typeof createApp>[] = []

function buildTestApp(overrides: Partial<AppConfig> = {}) {
  const app = createApp({ ...config, ...overrides })
  openApps.push(app)
  return app
}

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()))
})

describe("Family Board server", () => {
  it("reports health without internal details", async () => {
    const response = await buildTestApp().inject({
      method: "GET",
      url: "/api/health",
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers["cache-control"]).toBe("no-store")
    expect(response.json()).toEqual({ status: "ok" })
  })

  it("serves the temporary scaffolding page", async () => {
    const response = await buildTestApp().inject({ method: "GET", url: "/" })

    expect(response.statusCode).toBe(200)
    expect(response.headers["content-type"]).toContain("text/html")
    expect(response.body).toContain("Black cat is sleeping on the couch")
  })

  it("returns a consistent not-found response", async () => {
    const response = await buildTestApp().inject({
      method: "GET",
      url: "/missing",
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
    const app = buildTestApp()
    app.post("/test-body-limit", async () => ({ status: "ok" }))

    const response = await app.inject({
      method: "POST",
      url: "/test-body-limit",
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
