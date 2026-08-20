import { describe, expect, it } from "vitest"

import {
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
