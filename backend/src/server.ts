import { createApp } from "./app.js"
import { loadConfig } from "./config.js"

function reportStartupFailure(error: unknown): void {
  const message = error instanceof Error ? error.message : "Unknown startup error"
  process.stderr.write(`${JSON.stringify({ level: "error", message: "Server startup failed", error: message })}\n`)
}

async function start(): Promise<void> {
  const config = loadConfig()
  const app = createApp(config)

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info({ signal }, "Shutting down")
    await app.close()
  }

  process.once("SIGINT", () => void shutdown("SIGINT"))
  process.once("SIGTERM", () => void shutdown("SIGTERM"))

  await app.listen({ host: config.host, port: config.port })
}

start().catch((error: unknown) => {
  reportStartupFailure(error)
  process.exitCode = 1
})
