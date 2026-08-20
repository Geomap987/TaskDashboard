import Fastify, {
  type FastifyError,
} from "fastify"

import type { AppConfig } from "./config.js"

const SCAFFOLDING_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Family Board</title>
  </head>
  <body>
    <main>
      <h1>Black cat is sleeping on the couch</h1>
    </main>
  </body>
</html>`

function loggerOptions(config: AppConfig) {
  if (config.nodeEnvironment === "test") {
    return false
  }

  return {
    level: config.logLevel,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "res.headers.set-cookie",
      ],
      censor: "[Redacted]",
    },
  }
}

export function createApp(config: AppConfig) {
  const app = Fastify({
    logger: loggerOptions(config),
    bodyLimit: config.bodyLimitBytes,
    trustProxy: config.nodeEnvironment === "production",
  })

  app.get("/api/health", async (_request, reply) => {
    return reply
      .header("cache-control", "no-store")
      .send({ status: "ok" })
  })

  app.get("/", async (_request, reply) => {
    return reply
      .header("cache-control", "no-store")
      .type("text/html; charset=utf-8")
      .send(SCAFFOLDING_PAGE)
  })

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    })
  })

  app.setErrorHandler(async (error: FastifyError, request, reply) => {
    const statusCode = error.statusCode ?? 500

    if (statusCode >= 500) {
      request.log.error({ error }, "Request failed")
    }

    if (statusCode === 413) {
      return reply.code(413).send({
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "The request body is too large.",
        },
      })
    }

    if (statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({
        error: {
          code: "BAD_REQUEST",
          message: "The request could not be processed.",
        },
      })
    }

    return reply.code(500).send({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "An unexpected error occurred.",
      },
    })
  })

  return app
}
