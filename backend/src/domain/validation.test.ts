import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { describe, expect, it } from "vitest"

import {
  COLUMN_NAME_MAX_CODE_POINTS,
  TASK_DETAILS_MAX_CODE_POINTS,
  TASK_TITLE_MAX_CODE_POINTS,
  canonicalizeColumnName,
  canonicalizeTaskDetails,
  canonicalizeTaskTitle,
  columnNameComparisonKey,
  countUnicodeCodePoints,
} from "./validation.js"

describe("canonical text validation", () => {
  it("normalizes to NFC and applies ECMAScript trimming", () => {
    expect(canonicalizeColumnName(" \tCafe\u0301\n")).toBe("Café")
    expect(canonicalizeTaskDetails("\u2003Finished together\u2003")).toBe(
      "Finished together",
    )
    expect(canonicalizeTaskDetails(" \n\t ")).toBe("")
  })

  it("counts Unicode code points instead of UTF-16 code units", () => {
    const title = "😀".repeat(80)
    expect(title.length).toBe(160)
    expect(countUnicodeCodePoints(title)).toBe(80)
    expect(canonicalizeTaskTitle(title)).toBe(title)
    expect(() => canonicalizeTaskTitle(`${title}😀`)).toThrow("80 Unicode code points")
  })

  it("rejects non-strings, empty required values, and U+0000", () => {
    expect(() => canonicalizeTaskTitle(42)).toThrow("must be a string")
    expect(() => canonicalizeTaskTitle("  ")).toThrow("between 1 and 80")
    expect(() => canonicalizeTaskDetails("safe\0unsafe")).toThrow("U+0000")
  })

  it("derives the approved case-insensitive column comparison key", () => {
    expect(columnNameComparisonKey(canonicalizeColumnName("CHECK Together"))).toBe(
      columnNameComparisonKey(canonicalizeColumnName("check together")),
    )
  })
})

describe("shared limits", () => {
  // The frontend enforces these same limits in its own module so the user is
  // told about a too-long title before a request is sent. Nothing links the two
  // at build time, so this test is what stops them drifting apart and letting
  // the client accept input the server then rejects.
  it("matches every limit the frontend enforces in src/board.ts", () => {
    const frontendBoard = readFileSync(
      fileURLToPath(new URL("../../../frontend/src/board.ts", import.meta.url)),
      "utf8",
    )

    function frontendLimit(name: string): number {
      const match = frontendBoard.match(new RegExp(`export const ${name} = (\\d+)`))
      if (match?.[1] === undefined) {
        throw new Error(`Could not read ${name} from frontend/src/board.ts`)
      }
      return Number(match[1])
    }

    expect(frontendLimit("TASK_TITLE_MAX_LENGTH")).toBe(TASK_TITLE_MAX_CODE_POINTS)
    expect(frontendLimit("TASK_DETAILS_MAX_LENGTH")).toBe(TASK_DETAILS_MAX_CODE_POINTS)
    expect(frontendLimit("COLUMN_NAME_MAX_LENGTH")).toBe(COLUMN_NAME_MAX_CODE_POINTS)
  })
})
