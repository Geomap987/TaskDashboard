import cookie from "@fastify/cookie"
import rateLimit from "@fastify/rate-limit"
import fastifyStatic from "@fastify/static"
import Fastify, {
  type FastifyError,
} from "fastify"

import type { AuthService } from "./auth/auth-service.js"
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from "./auth/session.js"
import { describeDevice } from "./auth/device-label.js"
import { BoardApiError } from "./board/errors.js"
import { BoardEventHub } from "./board/board-events.js"
import { BoardService } from "./board/board-service.js"
import { registerBoardRoutes } from "./board/routes.js"
import type { AppConfig } from "./config.js"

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

const PUBLIC_ROUTES = new Set([
  "GET /api/health",
  "POST /api/auth/login",
  "GET /api/auth/session",
  "POST /api/auth/logout",
])
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

// The board renders every task and column as text, so the only script and style
// sources are the built bundle itself. Inline styles stay allowed because
// dnd-kit writes drag transforms to the style attribute.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ")

// Vite emits content-hashed files under assets/; every other built file keeps a
// stable name, so only the hashed ones may be cached immutably.
function staticCacheControl(filePath: string): string {
  const normalizedPath = filePath.replaceAll("\\", "/")
  if (normalizedPath.endsWith(".html")) return "no-store"
  if (normalizedPath.includes("/assets/")) {
    return "public, max-age=31536000, immutable"
  }
  return "public, max-age=3600"
}

function errorResponse(code: string, message: string) {
  return { error: { code, message } }
}

export function createApp(
  config: AppConfig,
  authService: AuthService,
  boardService: BoardService,
  options: {
    frontendRootPath?: string | undefined
    boardEvents?: BoardEventHub
    sessionValidationIntervalMs?: number
  } = {},
) {
  const boardEvents = options.boardEvents ?? new BoardEventHub()
  const sessionValidationIntervalMs =
    options.sessionValidationIntervalMs ?? 15_000
  const app = Fastify({
    logger: loggerOptions(config),
    bodyLimit: config.bodyLimitBytes,
    trustProxy:
      config.nodeEnvironment === "production"
        ? (_address: string, hop: number) => hop === 0
        : false,
  })

  app.register(cookie)
  app.register(rateLimit, {
    global: false,
    errorResponseBuilder: () =>
      errorResponse(
        "TOO_MANY_REQUESTS",
        "Too many authentication attempts. Try again later.",
      ),
  })
  if (options.frontendRootPath !== undefined) {
    app.register(fastifyStatic, {
      root: options.frontendRootPath,
      prefix: "/",
      index: false,
      cacheControl: false,
      setHeaders: (reply, filePath) => {
        reply.header("cache-control", staticCacheControl(filePath))
      },
    })
  }

  app.addHook("onRequest", async (request, reply) => {
    reply.header("content-security-policy", CONTENT_SECURITY_POLICY)
    reply.header("x-content-type-options", "nosniff")
    reply.header("x-frame-options", "DENY")
    reply.header("referrer-policy", "same-origin")
    if (request.url.startsWith("/api/")) {
      reply.header("cache-control", "no-store")
    }
    const origin = request.headers.origin
    if (origin !== undefined && origin !== config.appOrigin) {
      return reply
        .code(403)
        .send(errorResponse("ORIGIN_NOT_ALLOWED", "Request origin is not allowed."))
    }
    if (STATE_CHANGING_METHODS.has(request.method) && origin !== config.appOrigin) {
      return reply
        .code(403)
        .send(errorResponse("ORIGIN_REQUIRED", "A same-origin request is required."))
    }
  })

  app.addHook("preHandler", async (request, reply) => {
    if (!request.url.startsWith("/api/")) return
    const routeKey = `${request.method} ${request.routeOptions.url}`
    if (PUBLIC_ROUTES.has(routeKey)) return

    const token = request.cookies[SESSION_COOKIE_NAME]
    if (!authService.sessionIsValid(token)) {
      return reply
        .code(401)
        .send(errorResponse("AUTHENTICATION_REQUIRED", "Authentication is required."))
    }
  })

  app.get("/api/health", async (_request, reply) => {
    return reply
      .header("cache-control", "no-store")
      .send({ status: "ok" })
  })

  let checkFailedSignInLimit:
    | ReturnType<typeof app.createRateLimit>
    | undefined

  app.post("/api/auth/login", async (request, reply) => {
    checkFailedSignInLimit ??= app.createRateLimit({
      max: 5,
      timeWindow: "15 minutes",
    })
    const rateLimitStatus = await checkFailedSignInLimit(request, {
      increment: false,
    })
    if (!rateLimitStatus.isAllowed && rateLimitStatus.isExceeded) {
      return reply.code(429).send(
        errorResponse(
          "TOO_MANY_REQUESTS",
          "Too many authentication attempts. Try again later.",
        ),
      )
    }

    const body = request.body
    const accessCode =
      typeof body === "object" && body !== null && "accessCode" in body
        ? (body as { accessCode: unknown }).accessCode
        : undefined

    if (typeof accessCode !== "string") {
      const failedAttempt = await checkFailedSignInLimit(request)
      if (!failedAttempt.isAllowed && failedAttempt.isExceeded) {
        return reply.code(429).send(
          errorResponse(
            "TOO_MANY_REQUESTS",
            "Too many authentication attempts. Try again later.",
          ),
        )
      }
      return reply
        .code(401)
        .send(errorResponse("AUTHENTICATION_FAILED", "Authentication failed."))
    }

    const session = await authService.signIn(
      accessCode,
      describeDevice(request.headers["user-agent"]),
    )
    if (session === undefined) {
      const failedAttempt = await checkFailedSignInLimit(request)
      if (!failedAttempt.isAllowed && failedAttempt.isExceeded) {
        return reply.code(429).send(
          errorResponse(
            "TOO_MANY_REQUESTS",
            "Too many authentication attempts. Try again later.",
          ),
        )
      }
      return reply
        .code(401)
        .send(errorResponse("AUTHENTICATION_FAILED", "Authentication failed."))
    }

    return reply
      .setCookie(SESSION_COOKIE_NAME, session.token, {
        path: "/",
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: "strict",
        maxAge: SESSION_TTL_SECONDS,
        expires: new Date(session.expiresAt),
      })
      .send({ authenticated: true })
  })

  app.get("/api/auth/session", async (request) => ({
    authenticated: authService.sessionIsValid(request.cookies[SESSION_COOKIE_NAME]),
  }))

  app.post("/api/auth/logout", async (request, reply) => {
    const sessionToken = request.cookies[SESSION_COOKIE_NAME]
    authService.signOut(sessionToken)
    boardEvents.closeSession(sessionToken)
    return reply
      .clearCookie(SESSION_COOKIE_NAME, {
        path: "/",
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: "strict",
      })
      .code(204)
      .send()
  })

  const closeRevokedStreams = () =>
    boardEvents.closeInvalidSessions((sessionToken) =>
      authService.sessionIsValid(sessionToken),
    )

  app.get("/api/auth/sessions", async (request) => ({
    sessions: authService.listSessions(request.cookies[SESSION_COOKIE_NAME]),
  }))

  app.delete<{ Params: { sessionId: string } }>(
    "/api/auth/sessions/:sessionId",
    async (request, reply) => {
      const revoked = authService.revokeSession(request.params.sessionId)
      if (!revoked) {
        return reply
          .code(404)
          .send(errorResponse("NOT_FOUND", "That device is no longer signed in."))
      }
      closeRevokedStreams()
      // Revoking the current device is equivalent to signing out here.
      if (!authService.sessionIsValid(request.cookies[SESSION_COOKIE_NAME])) {
        reply.clearCookie(SESSION_COOKIE_NAME, {
          path: "/",
          httpOnly: true,
          secure: config.cookieSecure,
          sameSite: "strict",
        })
      }
      return reply.code(204).send()
    },
  )

  app.post("/api/auth/sessions/revoke-others", async (request) => {
    const revokedCount = authService.signOutOtherDevices(
      request.cookies[SESSION_COOKIE_NAME],
    )
    closeRevokedStreams()
    return { revokedCount }
  })

  registerBoardRoutes(app, boardService, boardEvents, authService)

  if (options.frontendRootPath !== undefined) {
    app.get("/", async (_request, reply) =>
      reply
        .header("cache-control", "no-store")
        .sendFile("index.html", { cacheControl: false }),
    )
  }

  app.setNotFoundHandler(async (request, reply) => {
    if (
      options.frontendRootPath !== undefined &&
      (request.method === "GET" || request.method === "HEAD") &&
      !request.url.startsWith("/api/")
    ) {
      return reply
        .header("cache-control", "no-store")
        .sendFile("index.html", { cacheControl: false })
    }
    return reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "The requested resource was not found.",
      },
    })
  })

  app.setErrorHandler(async (error: FastifyError, request, reply) => {
    if (error instanceof BoardApiError) {
      return reply
        .code(error.statusCode)
        .send(errorResponse(error.code, error.publicMessage))
    }

    if (error.code === "SQLITE_BUSY") {
      return reply.code(503).send(
        errorResponse(
          "SERVICE_UNAVAILABLE",
          "The board is temporarily busy. Try again.",
        ),
      )
    }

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

    if (statusCode === 429) {
      return reply.code(429).send(
        errorResponse(
          "TOO_MANY_REQUESTS",
          "Too many authentication attempts. Try again later.",
        ),
      )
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

  const sessionValidationTimer = setInterval(() => {
    boardEvents.closeInvalidSessions((sessionToken) =>
      authService.sessionIsValid(sessionToken),
    )
    boardEvents.keepAlive()
  }, sessionValidationIntervalMs)
  sessionValidationTimer.unref()
  app.addHook("preClose", async () => {
    clearInterval(sessionValidationTimer)
    boardEvents.closeAll()
  })

  return app
}
