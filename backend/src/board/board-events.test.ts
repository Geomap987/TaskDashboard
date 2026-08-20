import { afterEach, describe, expect, it, vi } from "vitest"

import { createApp } from "../app.js"
import { AuthService } from "../auth/auth-service.js"
import { createSession, SESSION_COOKIE_NAME } from "../auth/session.js"
import type { AppConfig } from "../config.js"
import {
  initializeDatabase,
  type DatabaseContext,
} from "../database/database.js"
import { BoardEventHub } from "./board-events.js"
import { BoardService } from "./board-service.js"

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

interface TestContext {
  app: ReturnType<typeof createApp>
  database: DatabaseContext
  boardEvents: BoardEventHub
  cookie: string
  closed: boolean
}

interface SseEvent {
  event: string
  data: { version: number }
  id?: string
}

class SseReader {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>
  private readonly decoder = new TextDecoder()
  private buffer = ""

  constructor(body: ReadableStream<Uint8Array>) {
    this.reader = body.getReader()
  }

  async nextEvent(): Promise<SseEvent | undefined> {
    while (true) {
      const boundary = this.buffer.indexOf("\n\n")
      if (boundary !== -1) {
        const frame = this.buffer.slice(0, boundary)
        this.buffer = this.buffer.slice(boundary + 2)
        const fields = new Map<string, string>()
        for (const line of frame.split("\n")) {
          const separator = line.indexOf(":")
          if (separator !== -1) {
            fields.set(line.slice(0, separator), line.slice(separator + 1).trim())
          }
        }
        const event = fields.get("event")
        const data = fields.get("data")
        if (event !== undefined && data !== undefined) {
          const id = fields.get("id")
          return {
            event,
            data: JSON.parse(data) as { version: number },
            ...(id === undefined ? {} : { id }),
          }
        }
        continue
      }

      const chunk = await this.reader.read()
      if (chunk.done) return undefined
      this.buffer += this.decoder.decode(chunk.value, { stream: true })
    }
  }

  async cancel(): Promise<void> {
    await this.reader.cancel()
  }
}

const contexts: TestContext[] = []

function buildTestApp(sessionValidationIntervalMs = 15_000): TestContext {
  const database = initializeDatabase({ databasePath: ":memory:" })
  const session = createSession(database.sqlite)
  const boardEvents = new BoardEventHub()
  const context: TestContext = {
    app: createApp(
      config,
      new AuthService(database.sqlite),
      new BoardService(database.db),
      { boardEvents, sessionValidationIntervalMs },
    ),
    database,
    boardEvents,
    cookie: `${SESSION_COOKIE_NAME}=${session.token}`,
    closed: false,
  }
  contexts.push(context)
  return context
}

async function closeContext(context: TestContext): Promise<void> {
  if (context.closed) return
  context.closed = true
  await context.app.close()
  context.database.close()
}

async function within<T>(promise: Promise<T>, milliseconds = 2_000): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Timed out waiting for SSE data")), milliseconds)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function openStream(origin: string, cookie: string) {
  const response = await fetch(`${origin}/api/board/events`, {
    headers: { cookie },
  })
  expect(response.status).toBe(200)
  expect(response.headers.get("content-type")).toContain("text/event-stream")
  expect(response.headers.get("cache-control")).toBe("no-store")
  if (response.body === null) throw new Error("SSE response body is missing")
  return new SseReader(response.body)
}

afterEach(async () => {
  await Promise.all(contexts.splice(0).map(closeContext))
})

describe("board live-update events", () => {
  it("rejects an unauthenticated stream", async () => {
    const context = buildTestApp()
    const response = await context.app.inject({
      method: "GET",
      url: "/api/board/events",
    })

    expect(response.statusCode).toBe(401)
    expect(response.json()).toEqual({
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "Authentication is required.",
      },
    })
  })

  it("publishes committed versions in order and reports the current version after reconnect", async () => {
    const context = buildTestApp()
    const origin = await context.app.listen({ host: "127.0.0.1", port: 0 })
    const stream = await openStream(origin, context.cookie)
    const publish = vi.spyOn(context.boardEvents, "publish")

    await expect(within(stream.nextEvent())).resolves.toEqual({
      event: "ready",
      data: { version: 1 },
    })

    const firstMutation = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { cookie: context.cookie, origin: config.appOrigin },
      payload: {
        expectedVersion: 1,
        columnId: "to-do",
        title: "Live task one",
        details: "",
      },
    })
    expect(firstMutation.statusCode).toBe(201)
    await expect(within(stream.nextEvent())).resolves.toEqual({
      event: "board-updated",
      data: { version: 2 },
      id: "2",
    })

    const secondMutation = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { cookie: context.cookie, origin: config.appOrigin },
      payload: {
        expectedVersion: 2,
        columnId: "doing",
        title: "Live task two",
        details: "",
      },
    })
    expect(secondMutation.statusCode).toBe(201)
    await expect(within(stream.nextEvent())).resolves.toEqual({
      event: "board-updated",
      data: { version: 3 },
      id: "3",
    })
    expect(publish.mock.calls.map(([version]) => version)).toEqual([2, 3])

    const failedMutation = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { cookie: context.cookie, origin: config.appOrigin },
      payload: {
        expectedVersion: 1,
        columnId: "done",
        title: "Stale live task",
        details: "",
      },
    })
    expect(failedMutation.statusCode).toBe(409)
    expect(publish).toHaveBeenCalledTimes(2)

    await stream.cancel()
    const thirdMutation = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { cookie: context.cookie, origin: config.appOrigin },
      payload: {
        expectedVersion: 3,
        columnId: "done",
        title: "Changed while disconnected",
        details: "",
      },
    })
    expect(thirdMutation.statusCode).toBe(201)

    const reconnected = await openStream(origin, context.cookie)
    await expect(within(reconnected.nextEvent())).resolves.toEqual({
      event: "ready",
      data: { version: 4 },
    })
    await reconnected.cancel()
  })

  it("closes streams after sign-out, session invalidation, and app shutdown", async () => {
    const context = buildTestApp(10)
    const origin = await context.app.listen({ host: "127.0.0.1", port: 0 })
    const signedOutStream = await openStream(origin, context.cookie)
    await within(signedOutStream.nextEvent())

    const logout = await context.app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: context.cookie, origin: config.appOrigin },
    })
    expect(logout.statusCode).toBe(204)
    await expect(within(signedOutStream.nextEvent())).resolves.toBeUndefined()

    const invalidatedSession = createSession(context.database.sqlite)
    const invalidatedCookie = `${SESSION_COOKIE_NAME}=${invalidatedSession.token}`
    const invalidatedStream = await openStream(origin, invalidatedCookie)
    await within(invalidatedStream.nextEvent())
    context.database.sqlite.prepare("DELETE FROM sessions").run()
    await expect(within(invalidatedStream.nextEvent())).resolves.toBeUndefined()

    const shutdownSession = createSession(context.database.sqlite)
    const shutdownStream = await openStream(
      origin,
      `${SESSION_COOKIE_NAME}=${shutdownSession.token}`,
    )
    await within(shutdownStream.nextEvent())
    await closeContext(context)
    await expect(within(shutdownStream.nextEvent())).resolves.toBeUndefined()
  })
})
