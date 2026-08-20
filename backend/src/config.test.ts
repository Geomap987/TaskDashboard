import { describe, expect, it } from "vitest"

import { loadConfig } from "./config.js"

describe("loadConfig", () => {
  it("uses safe local defaults", () => {
    expect(loadConfig({})).toEqual({
      host: "0.0.0.0",
      port: 3000,
      nodeEnvironment: "development",
      bodyLimitBytes: 32 * 1024,
      logLevel: "info",
      databasePath: "data/family-board.sqlite",
      appOrigin: "http://localhost:3000",
      cookieSecure: false,
      initialAccessCode: undefined,
    })
  })

  it("parses supported values", () => {
    expect(
      loadConfig({
        HOST: "127.0.0.1",
        PORT: "4100",
        NODE_ENV: "production",
        BODY_LIMIT_BYTES: "65536",
        LOG_LEVEL: "warn",
        DATABASE_PATH: "C:/data/family.sqlite",
        APP_ORIGIN: "https://family.example",
        INITIAL_ACCESS_CODE: "  exact secret  ",
      }),
    ).toEqual({
      host: "127.0.0.1",
      port: 4100,
      nodeEnvironment: "production",
      bodyLimitBytes: 65_536,
      logLevel: "warn",
      databasePath: "C:/data/family.sqlite",
      appOrigin: "https://family.example",
      cookieSecure: true,
      initialAccessCode: "  exact secret  ",
    })
  })

  it("uses the durable production database path by default", () => {
    expect(
      loadConfig({
        NODE_ENV: "production",
        APP_ORIGIN: "https://family.example",
      }).databasePath,
    ).toBe("/data/family-board.sqlite")
  })

  it("requires an HTTPS origin in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow("APP_ORIGIN")
    expect(() =>
      loadConfig({ NODE_ENV: "production", APP_ORIGIN: "http://family.example" }),
    ).toThrow("HTTPS")
  })

  it("rejects origins with paths, queries, or credentials", () => {
    expect(() => loadConfig({ APP_ORIGIN: "https://family.example/board" })).toThrow(
      "origin",
    )
    expect(() => loadConfig({ APP_ORIGIN: "https://user@family.example" })).toThrow(
      "origin",
    )
  })

  it.each([
    [{ PORT: "0" }, "PORT"],
    [{ PORT: "not-a-port" }, "PORT"],
    [{ NODE_ENV: "staging" }, "NODE_ENV"],
    [{ BODY_LIMIT_BYTES: "100" }, "BODY_LIMIT_BYTES"],
    [{ LOG_LEVEL: "verbose" }, "LOG_LEVEL"],
  ])("rejects invalid configuration %o", (environment, expectedName) => {
    expect(() => loadConfig(environment)).toThrow(expectedName)
  })
})
