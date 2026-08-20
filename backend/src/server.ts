import { createApp } from "./app.js"
import { loadConfig } from "./config.js"
import { initializeDatabase } from "./database/database.js"

function reportStartupFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : "Unknown startup error"
  process.stderr.write(`${JSON.stringify({ level: "error", message: "Server startup failed", error: message })}\n`)
}

async function start(): Promise<void> {
  const config = loadConfig()
  const database = initializeDatabase({ databasePath: config.databasePath })
  const app = createApp(config)

  app.addHook("onClose", async () => {
    database.close()
  })

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info({ signal }, "Shutting down")
    await app.close()
  }

  process.once("SIGINT", () => void shutdown("SIGINT"))
  process.once("SIGTERM", () => void shutdown("SIGTERM"))

  try {
    await app.listen({ host: config.host, port: config.port })
  } catch (error) {
    await app.close()
    throw error
  }
}

start().catch((error: unknown) => {
  reportStartupFailure(error)
  process.exitCode = 1
})
