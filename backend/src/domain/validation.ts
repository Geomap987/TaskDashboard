export const TASK_TITLE_MAX_CODE_POINTS = 80
export const TASK_DETAILS_MAX_CODE_POINTS = 600
export const COLUMN_NAME_MAX_CODE_POINTS = 30

interface CanonicalTextOptions {
  fieldName: string
  minimumCodePoints: number
  maximumCodePoints: number
}

export function countUnicodeCodePoints(value: string): number {
  return Array.from(value).length
}

export function canonicalizeText(
  value: unknown,
  options: CanonicalTextOptions,
): string {
  if (typeof value !== "string") {
    throw new Error(`${options.fieldName} must be a string`)
  }

  const canonical = value.normalize("NFC").trim()
  if (canonical.includes("\0")) {
    throw new Error(`${options.fieldName} must not contain U+0000`)
  }

  const length = countUnicodeCodePoints(canonical)
  if (length < options.minimumCodePoints || length > options.maximumCodePoints) {
    throw new Error(
      `${options.fieldName} must contain between ${options.minimumCodePoints} and ${options.maximumCodePoints} Unicode code points`,
    )
  }

  return canonical
}

export function canonicalizeColumnName(value: unknown): string {
  return canonicalizeText(value, {
    fieldName: "Column name",
    minimumCodePoints: 1,
    maximumCodePoints: COLUMN_NAME_MAX_CODE_POINTS,
  })
}

export function columnNameComparisonKey(canonicalName: string): string {
  return canonicalName.toLowerCase()
}

export function canonicalizeTaskTitle(value: unknown): string {
  return canonicalizeText(value, {
    fieldName: "Task title",
    minimumCodePoints: 1,
    maximumCodePoints: TASK_TITLE_MAX_CODE_POINTS,
  })
}

export function canonicalizeTaskDetails(value: unknown): string {
  return canonicalizeText(value, {
    fieldName: "Task details",
    minimumCodePoints: 0,
    maximumCodePoints: TASK_DETAILS_MAX_CODE_POINTS,
  })
}
