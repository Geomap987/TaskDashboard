const NODE_ENVIRONMENTS = ["development", "test", "production"] as const
const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const

type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number]
type LogLevel = (typeof LOG_LEVELS)[number]

export interface AppConfig {
  host: string
  port: number
  nodeEnvironment: NodeEnvironment
  bodyLimitBytes: number
  logLevel: LogLevel
  databasePath: string
}

const DEFAULT_PORT = 3000
const DEFAULT_BODY_LIMIT_BYTES = 32 * 1024

function parseIntegerInRange(
  name: string,
  value: string | undefined,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined || value.trim() === "") {
    return defaultValue
  }

  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}`)
  }

  return parsed
}

function parseChoice<const Choices extends readonly string[]>(
  name: string,
  value: string | undefined,
  choices: Choices,
  defaultValue: Choices[number],
): Choices[number] {
  if (value === undefined || value.trim() === "") {
    return defaultValue
  }

  if (!choices.includes(value)) {
    throw new Error(`${name} must be one of: ${choices.join(", ")}`)
  }

  return value
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const host = environment.HOST?.trim() || "0.0.0.0"
  const nodeEnvironment = parseChoice(
    "NODE_ENV",
    environment.NODE_ENV,
    NODE_ENVIRONMENTS,
    "development",
  )
  const databasePath =
    environment.DATABASE_PATH?.trim() ||
    (nodeEnvironment === "production" ? "/data/family-board.sqlite" : "data/family-board.sqlite")

  return {
    host,
    port: parseIntegerInRange("PORT", environment.PORT, DEFAULT_PORT, 1, 65_535),
    nodeEnvironment,
    bodyLimitBytes: parseIntegerInRange(
      "BODY_LIMIT_BYTES",
      environment.BODY_LIMIT_BYTES,
      DEFAULT_BODY_LIMIT_BYTES,
      1_024,
      1_048_576,
    ),
    logLevel: parseChoice("LOG_LEVEL", environment.LOG_LEVEL, LOG_LEVELS, "info"),
    databasePath,
  }
}
