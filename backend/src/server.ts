import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { createApp } from "./app.js"
import { AuthService } from "./auth/auth-service.js"
import { initializeAccessCode } from "./auth/access-code.js"
import { deleteExpiredSessions } from "./auth/session.js"
import { BoardService } from "./board/board-service.js"
import { loadConfig } from "./config.js"
import { initializeDatabase } from "./database/database.js"
import { validateDatabaseIntegrity } from "./database/integrity.js"

const FRONTEND_DIST_PATH = fileURLToPath(
  new URL("../../frontend/dist", import.meta.url),
)

function reportStartupFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : "Unknown startup error"
  process.stderr.write(`${JSON.stringify({ level: "error", message: "Server startup failed", error: message })}\n`)
}

async function start(): Promise<void> {
  const config = loadConfig()
  const database = initializeDatabase({ databasePath: config.databasePath })
  let app: ReturnType<typeof createApp> | undefined

  try {
    await initializeAccessCode(database.sqlite, config.initialAccessCode)
    deleteExpiredSessions(database.sqlite)
    validateDatabaseIntegrity(database.sqlite, { requireAccessCode: true })
    if (config.nodeEnvironment === "production" && !existsSync(FRONTEND_DIST_PATH)) {
      throw new Error("The production frontend build is missing")
    }
    app = createApp(
      config,
      new AuthService(database.sqlite),
      new BoardService(database.db),
      {
        frontendRootPath: existsSync(FRONTEND_DIST_PATH)
          ? FRONTEND_DIST_PATH
          : undefined,
      },
    )

    app.addHook("onClose", async () => {
      database.close()
    })

    const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
      app?.log.info({ signal }, "Shutting down")
      await app?.close()
    }

    process.once("SIGINT", () => void shutdown("SIGINT"))
    process.once("SIGTERM", () => void shutdown("SIGTERM"))
    await app.listen({ host: config.host, port: config.port })
  } catch (error) {
    if (app !== undefined) {
      await app.close()
    } else if (database.sqlite.open) {
      database.close()
    }
    throw error
  }
}

start().catch((error: unknown) => {
  reportStartupFailure(error)
  process.exitCode = 1
})
