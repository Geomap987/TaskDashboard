import type { FastifyInstance } from "fastify"

import { BoardService } from "./board-service.js"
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
): void {
  app.get("/api/board", async () => ({ board: boardService.readBoard() }))

  app.post("/api/tasks", async (request, reply) => {
    const board = boardService.createTask(parseCreateTaskCommand(request.body))
    return reply.code(201).send({ board })
  })

  app.patch("/api/tasks/:taskId", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    return { board: boardService.editTask(taskId, parseEditTaskCommand(request.body)) }
  })

  app.delete("/api/tasks/:taskId", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    return { board: boardService.deleteTask(taskId, parseVersionCommand(request.body)) }
  })

  app.post("/api/tasks/:taskId/move", async (request) => {
    const taskId = routeIdentifier(request.params, "taskId")
    return { board: boardService.moveTask(taskId, parseMoveTaskCommand(request.body)) }
  })

  app.patch("/api/columns/:columnId", async (request) => {
    const columnId = routeIdentifier(request.params, "columnId")
    return {
      board: boardService.renameColumn(
        columnId,
        parseRenameColumnCommand(request.body),
      ),
    }
  })
}
