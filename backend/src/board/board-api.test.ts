import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import { createApp } from "../app.js"
import { AuthService } from "../auth/auth-service.js"
import { createSession, SESSION_COOKIE_NAME } from "../auth/session.js"
import type { AppConfig } from "../config.js"
import {
  initializeDatabase,
  type DatabaseContext,
} from "../database/database.js"
import { BoardService, type BoardView } from "./board-service.js"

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
  cookie: string
  closed: boolean
}

const contexts: TestContext[] = []
const temporaryDirectories: string[] = []

function buildTestApp(databasePath = ":memory:"): TestContext {
  const database = initializeDatabase({ databasePath })
  const session = createSession(database.sqlite)
  const context: TestContext = {
    app: createApp(
      config,
      new AuthService(database.sqlite),
      new BoardService(database.db),
    ),
    database,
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

function authenticatedHeaders(context: TestContext, stateChanging = false) {
  return {
    cookie: context.cookie,
    ...(stateChanging ? { origin: config.appOrigin } : {}),
  }
}

async function readBoard(context: TestContext): Promise<BoardView> {
  const response = await context.app.inject({
    method: "GET",
    url: "/api/board",
    headers: authenticatedHeaders(context),
  })
  expect(response.statusCode).toBe(200)
  return (response.json() as { board: BoardView }).board
}

function taskIds(board: BoardView, columnId: string): string[] {
  const column = board.columns.find((item) => item.id === columnId)
  if (column === undefined) throw new Error(`Missing column ${columnId}`)
  return column.tasks.map((task) => task.id)
}

afterEach(async () => {
  await Promise.all(contexts.splice(0).map(closeContext))
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe("board reads and authorization", () => {
  it("returns the one ordered family board and its concurrency version", async () => {
    const context = buildTestApp()
    const board = await readBoard(context)

    expect(board.id).toBe(1)
    expect(board.version).toBe(1)
    expect(board.columns.map((column) => column.name)).toEqual([
      "To Do",
      "Doing",
      "Check Together",
      "Done",
    ])
    expect(board.columns.map((column) => column.position)).toEqual([0, 1, 2, 3])
    expect(board.columns.flatMap((column) => column.tasks)).toHaveLength(8)
    for (const column of board.columns) {
      expect(column.tasks.map((task) => task.position)).toEqual(
        column.tasks.map((_task, position) => position),
      )
    }
  })

  it("rejects unauthenticated board reads and writes", async () => {
    const context = buildTestApp()
    const read = await context.app.inject({ method: "GET", url: "/api/board" })
    const write = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: { origin: config.appOrigin },
      payload: {
        expectedVersion: 1,
        columnId: "to-do",
        title: "Unauthorized task",
      },
    })

    expect(read.statusCode).toBe(401)
    expect(write.statusCode).toBe(401)
    expect((await readBoard(context)).version).toBe(1)
  })
})

describe("task API", () => {
  it("creates an appended task with canonical Unicode text", async () => {
    const context = buildTestApp()
    const response = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        columnId: "doing",
        title: "  Caf\u0065\u0301 table  ",
        details: "  Wipe it carefully.  ",
      },
    })

    expect(response.statusCode).toBe(201)
    const board = (response.json() as { board: BoardView }).board
    expect(board.version).toBe(2)
    const created = board.columns
      .find((column) => column.id === "doing")
      ?.tasks.at(-1)
    expect(created).toMatchObject({
      title: "Café table",
      details: "Wipe it carefully.",
      position: 2,
    })
    expect((await readBoard(context)).version).toBe(2)
  })

  it("edits task text without changing its position", async () => {
    const context = buildTestApp()
    const response = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/task-feed-cat",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        title: "Feed our cat",
        details: "Use the blue cup.",
      },
    })

    expect(response.statusCode).toBe(200)
    const board = (response.json() as { board: BoardView }).board
    expect(board.version).toBe(2)
    expect(board.columns[0]?.tasks[0]).toMatchObject({
      id: "task-feed-cat",
      title: "Feed our cat",
      details: "Use the blue cup.",
      position: 0,
    })
  })

  it("requires a valid version before deleting and closes the position gap", async () => {
    const context = buildTestApp()
    const rejectedWithoutVersion = await context.app.inject({
      method: "DELETE",
      url: "/api/tasks/task-set-table",
      headers: authenticatedHeaders(context, true),
      payload: {},
    })
    expect(rejectedWithoutVersion.statusCode).toBe(400)
    expect((await readBoard(context)).version).toBe(1)

    const deleted = await context.app.inject({
      method: "DELETE",
      url: "/api/tasks/task-set-table",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1 },
    })
    expect(deleted.statusCode).toBe(200)
    const board = (deleted.json() as { board: BoardView }).board
    expect(board.version).toBe(2)
    expect(taskIds(board, "to-do")).toEqual([
      "task-feed-cat",
      "task-clothes-away",
    ])
    expect(board.columns[0]?.tasks.map((task) => task.position)).toEqual([0, 1])
  })

  it("moves tasks across columns and within one column using targetIndex", async () => {
    const context = buildTestApp()
    const crossColumn = await context.app.inject({
      method: "POST",
      url: "/api/tasks/task-feed-cat/move",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        targetColumnId: "doing",
        targetIndex: 1,
      },
    })
    expect(crossColumn.statusCode).toBe(200)
    const afterCrossColumn = (crossColumn.json() as { board: BoardView }).board
    expect(taskIds(afterCrossColumn, "to-do")).toEqual([
      "task-set-table",
      "task-clothes-away",
    ])
    expect(taskIds(afterCrossColumn, "doing")).toEqual([
      "task-water-plants",
      "task-feed-cat",
      "task-reading-corner",
    ])

    const sameColumn = await context.app.inject({
      method: "POST",
      url: "/api/tasks/task-reading-corner/move",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 2,
        targetColumnId: "doing",
        targetIndex: 0,
      },
    })
    expect(sameColumn.statusCode).toBe(200)
    const finalBoard = (sameColumn.json() as { board: BoardView }).board
    expect(finalBoard.version).toBe(3)
    expect(taskIds(finalBoard, "doing")).toEqual([
      "task-reading-corner",
      "task-water-plants",
      "task-feed-cat",
    ])
    expect(
      finalBoard.columns
        .find((column) => column.id === "doing")
        ?.tasks.map((task) => task.position),
    ).toEqual([0, 1, 2])
  })

  it("rejects an invalid move destination or index without changing the board", async () => {
    const context = buildTestApp()
    const missingColumn = await context.app.inject({
      method: "POST",
      url: "/api/tasks/task-feed-cat/move",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        targetColumnId: "missing-column",
        targetIndex: 0,
      },
    })
    expect(missingColumn.statusCode).toBe(404)

    const invalidIndex = await context.app.inject({
      method: "POST",
      url: "/api/tasks/task-feed-cat/move",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        targetColumnId: "doing",
        targetIndex: 99,
      },
    })
    expect(invalidIndex.statusCode).toBe(400)

    const board = await readBoard(context)
    expect(board.version).toBe(1)
    expect(taskIds(board, "to-do")).toEqual([
      "task-feed-cat",
      "task-set-table",
      "task-clothes-away",
    ])
    expect(taskIds(board, "doing")).toEqual([
      "task-water-plants",
      "task-reading-corner",
    ])
  })

  it("stores SQL-like and HTML-like input as ordinary text", async () => {
    const context = buildTestApp()
    const title = "Wash dishes'); DROP TABLE tasks;--"
    const details = "<script>alert('no')</script>"
    const created = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1, columnId: "done", title, details },
    })

    expect(created.statusCode).toBe(201)
    const board = (created.json() as { board: BoardView }).board
    expect(
      board.columns
        .find((column) => column.id === "done")
        ?.tasks.some((task) => task.title === title && task.details === details),
    ).toBe(true)
    expect(
      (context.database.sqlite
        .prepare("SELECT count(*) AS count FROM tasks")
        .get() as { count: number }).count,
    ).toBe(9)
  })
})

describe("column, validation, and conflict behavior", () => {
  it("renames a column and rejects empty or duplicate names without a version change", async () => {
    const context = buildTestApp()
    const renamed = await context.app.inject({
      method: "PATCH",
      url: "/api/columns/to-do",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1, name: "  Ready to help  " },
    })
    expect(renamed.statusCode).toBe(200)
    expect(
      (renamed.json() as { board: BoardView }).board.columns[0]?.name,
    ).toBe("Ready to help")

    const duplicate = await context.app.inject({
      method: "PATCH",
      url: "/api/columns/doing",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 2, name: "ready TO HELP" },
    })
    expect(duplicate.statusCode).toBe(400)
    expect(duplicate.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Column names must be unique.",
      },
    })

    const empty = await context.app.inject({
      method: "PATCH",
      url: "/api/columns/doing",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 2, name: "   " },
    })
    expect(empty.statusCode).toBe(400)
    expect((await readBoard(context)).version).toBe(2)
  })

  it("enforces code-point limits and rejects invalid identifiers", async () => {
    const context = buildTestApp()
    const accepted = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 1,
        columnId: "to-do",
        title: "😀".repeat(80),
        details: "",
      },
    })
    expect(accepted.statusCode).toBe(201)

    const longTitle = await context.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 2,
        columnId: "to-do",
        title: "😀".repeat(81),
      },
    })
    const longDetails = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/task-feed-cat",
      headers: authenticatedHeaders(context, true),
      payload: {
        expectedVersion: 2,
        title: "Still valid",
        details: "x".repeat(601),
      },
    })
    const invalidId = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/%00invalid",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 2, title: "Valid", details: "" },
    })

    expect(longTitle.statusCode).toBe(400)
    expect(longDetails.statusCode).toBe(400)
    expect(invalidId.statusCode).toBe(400)
    expect((await readBoard(context)).version).toBe(2)
  })

  it("returns 409 for a stale mutation and preserves authoritative state", async () => {
    const context = buildTestApp()
    const first = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/task-feed-cat",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1, title: "First edit", details: "" },
    })
    expect(first.statusCode).toBe(200)

    const stale = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/task-feed-cat",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1, title: "Stale edit", details: "" },
    })
    expect(stale.statusCode).toBe(409)
    expect(stale.json()).toEqual({
      error: {
        code: "VERSION_CONFLICT",
        message: "The board changed. Reload it and try again.",
      },
    })

    const board = await readBoard(context)
    expect(board.version).toBe(2)
    expect(board.columns[0]?.tasks[0]?.title).toBe("First edit")
  })

  it("returns safe not-found responses and rolls the version increment back", async () => {
    const context = buildTestApp()
    const response = await context.app.inject({
      method: "PATCH",
      url: "/api/tasks/task-missing",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1, title: "Missing", details: "" },
    })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Task was not found." },
    })
    expect(response.body).not.toContain("SELECT")
    expect(response.body).not.toContain("SQLite")
    expect((await readBoard(context)).version).toBe(1)
  })

  it("rolls back staged positions and version after a mid-delete failure", async () => {
    const context = buildTestApp()
    context.database.sqlite.exec(`
      CREATE TEMP TRIGGER test_abort_delete
      BEFORE DELETE ON tasks
      WHEN OLD.id = 'task-set-table'
      BEGIN
        SELECT RAISE(ABORT, 'forced test failure');
      END
    `)

    const response = await context.app.inject({
      method: "DELETE",
      url: "/api/tasks/task-set-table",
      headers: authenticatedHeaders(context, true),
      payload: { expectedVersion: 1 },
    })
    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
      },
    })

    const board = await readBoard(context)
    expect(board.version).toBe(1)
    expect(taskIds(board, "to-do")).toEqual([
      "task-feed-cat",
      "task-set-table",
      "task-clothes-away",
    ])
    expect(board.columns[0]?.tasks.map((task) => task.position)).toEqual([0, 1, 2])
  })
})

describe("persistence", () => {
  it("preserves an accepted API mutation after reopening the database", async () => {
    const directory = mkdtempSync(join(tmpdir(), "family-board-phase4-"))
    temporaryDirectories.push(directory)
    const databasePath = join(directory, "family-board.sqlite")
    const first = buildTestApp(databasePath)

    const created = await first.app.inject({
      method: "POST",
      url: "/api/tasks",
      headers: authenticatedHeaders(first, true),
      payload: {
        expectedVersion: 1,
        columnId: "check-together",
        title: "Check tomorrow's weather",
        details: "Put an umbrella by the door if rain is expected.",
      },
    })
    expect(created.statusCode).toBe(201)
    await closeContext(first)

    const reopened = buildTestApp(databasePath)
    const board = await readBoard(reopened)
    expect(board.version).toBe(2)
    expect(
      board.columns
        .find((column) => column.id === "check-together")
        ?.tasks.some((task) => task.title === "Check tomorrow's weather"),
    ).toBe(true)
  })
})
