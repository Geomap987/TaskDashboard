import type { FastifyInstance } from "fastify"

import type { AuthService } from "../auth/auth-service.js"
import { SESSION_COOKIE_NAME } from "../auth/session.js"
import { BoardService } from "./board-service.js"
import { BoardEventHub } from "./board-events.js"
import {
  parseCreateTaskCommand,
  parseEditTaskCommand,
  parseIdentifier,
  parseMoveTaskCommand,
  parseRenameColumnCommand,
  parseVersionCommand,
} from "./input.js"

function routeIdentifier(
  params: unknown,
  name: "columnId" | "taskId",
): string {
  const value =
    typeof params === "object" && params !== null && name in params
      ? (params as Record<string, unknown>)[name]
      : undefined
  return parseIdentifier(value, name)
}

export function registerBoardRoutes(
  app: FastifyInstance,
  boardService: BoardService,
  boardEvents: BoardEventHub,
  authService: AuthService,
): void {
  app.get("/api/board", async () => ({ board: boardService.readBoard() }))

  app.get("/api/board/events", async (request, reply) => {
    const sessionToken = request.cookies[SESSION_COOKIE_NAME]
    if (sessionToken === undefined || !authService.sessionIsValid(sessionToken)) {
      return reply.code(401).send({
        error: {
          code: "AUTHENTICATION_REQUIRED",
          message: "Authentication is required.",
        },
      })
    }

    reply.hijack()
    reply.raw.writeHead(200, {
      "cache-control": "no-store",
      connection: "keep-alive",
      "content-type": "text/event-stream; charset=utf-8",
      "x-accel-buffering": "no",
    })
    reply.raw.flushHeaders()

    let closed = false
    let unsubscribe: () => void = () => {}
    const close = () => {
      if (closed) return
      closed = true
      unsubscribe()
      if (!reply.raw.destroyed) reply.raw.end()
    }
    const writeVersion = (event: "ready" | "board-updated", version: number) => {
      if (closed || reply.raw.destroyed) return
      const id = event === "board-updated" ? `id: ${version}\n` : ""
      reply.raw.write(
        `${id}event: ${event}\ndata: ${JSON.stringify({ version })}\n\n`,
      )
    }

    const writeKeepAlive = () => {
      if (closed || reply.raw.destroyed) return
      reply.raw.write(": keep-alive\n\n")
    }

    unsubscribe = boardEvents.subscribe(sessionToken, {
      sendVersion: (version) => writeVersion("board-updated", version),
      keepAlive: writeKeepAlive,
      close,
    })
    request.raw.once("close", close)
    reply.raw.once("error", close)
    reply.raw.write("retry: 2000\n\n")
    writeVersion("ready", boardService.readBoard().version)
  })

  app.post("/api/tasks", async (request, reply) => {
    const board = boardService.createTask(parseCreateTaskCommand(request.body))
    boardEvents.publish(board.version)
    return reply.code(201).send({ board })
  })

  app.patch("/api/tasks/:taskId", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    const board = boardService.editTask(taskId, parseEditTaskCommand(request.body))
    boardEvents.publish(board.version)
    return { board }
  })

  app.delete("/api/tasks/:taskId", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    const board = boardService.deleteTask(taskId, parseVersionCommand(request.body))
    boardEvents.publish(board.version)
    return { board }
  })

  app.post("/api/tasks/:taskId/move", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    const board = boardService.moveTask(taskId, parseMoveTaskCommand(request.body))
    boardEvents.publish(board.version)
    return { board }
  })

  app.patch("/api/columns/:columnId", async (request) => {
    const columnId = routeIdentifier(request.params, "columnId")
    const board = boardService.renameColumn(
      columnId,
      parseRenameColumnCommand(request.body),
    )
    boardEvents.publish(board.version)
    return { board }
  })
}
