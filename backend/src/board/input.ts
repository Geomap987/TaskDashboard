import {
  canonicalizeColumnName,
  canonicalizeTaskDetails,
  canonicalizeTaskTitle,
  countUnicodeCodePoints,
} from "../domain/validation.js"
import { validationError } from "./errors.js"

const IDENTIFIER_MAX_CODE_POINTS = 100

function requireObject(
  value: unknown,
  requiredKeys: readonly string[],
  optionalKeys: readonly string[] = [],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw validationError("The request body must be a JSON object.")
  }

  const record = value as Record<string, unknown>
  const allowedKeys = new Set([...requiredKeys, ...optionalKeys])
  for (const key of Object.keys(record)) {
    if (!allowedKeys.has(key)) {
      throw validationError(`Unexpected field: ${key}.`)
    }
  }
  for (const key of requiredKeys) {
    if (!Object.hasOwn(record, key)) {
      throw validationError(`Missing required field: ${key}.`)
    }
  }
  return record
}

function canonicalize(
  operation: (value: unknown) => string,
  value: unknown,
): string {
  try {
    return operation(value)
  } catch (error) {
    throw validationError(
      error instanceof Error ? error.message : "Text value is invalid.",
    )
  }
}

export function parseIdentifier(value: unknown, fieldName: string): string {
  if (
    typeof value !== "string" ||
    value.includes("\0") ||
    countUnicodeCodePoints(value) < 1 ||
    countUnicodeCodePoints(value) > IDENTIFIER_MAX_CODE_POINTS
  ) {
    throw validationError(`${fieldName} is invalid.`)
  }
  return value
}

function parseExpectedVersion(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw validationError("expectedVersion must be a positive integer.")
  }
  return value as number
}

function parseTargetIndex(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw validationError("targetIndex must be a non-negative integer.")
  }
  return value as number
}

export interface CreateTaskCommand {
  expectedVersion: number
  columnId: string
  title: string
  details: string
}

export function parseCreateTaskCommand(body: unknown): CreateTaskCommand {
  const record = requireObject(
    body,
    ["expectedVersion", "columnId", "title"],
    ["details"],
  )
  return {
    expectedVersion: parseExpectedVersion(record.expectedVersion),
    columnId: parseIdentifier(record.columnId, "columnId"),
    title: canonicalize(canonicalizeTaskTitle, record.title),
    details: canonicalize(canonicalizeTaskDetails, record.details ?? ""),
  }
}

export interface EditTaskCommand {
  expectedVersion: number
  title: string
  details: string
}

export function parseEditTaskCommand(body: unknown): EditTaskCommand {
  const record = requireObject(body, ["expectedVersion", "title", "details"])
  return {
    expectedVersion: parseExpectedVersion(record.expectedVersion),
    title: canonicalize(canonicalizeTaskTitle, record.title),
    details: canonicalize(canonicalizeTaskDetails, record.details),
  }
}

export interface VersionCommand {
  expectedVersion: number
}

export function parseVersionCommand(body: unknown): VersionCommand {
  const record = requireObject(body, ["expectedVersion"])
  return { expectedVersion: parseExpectedVersion(record.expectedVersion) }
}

export interface MoveTaskCommand extends VersionCommand {
  targetColumnId: string
  targetIndex: number
}

export function parseMoveTaskCommand(body: unknown): MoveTaskCommand {
  const record = requireObject(body, [
    "expectedVersion",
    "targetColumnId",
    "targetIndex",
  ])
  return {
    expectedVersion: parseExpectedVersion(record.expectedVersion),
    targetColumnId: parseIdentifier(record.targetColumnId, "targetColumnId"),
    targetIndex: parseTargetIndex(record.targetIndex),
  }
}

export interface RenameColumnCommand extends VersionCommand {
  name: string
}

export function parseRenameColumnCommand(body: unknown): RenameColumnCommand {
  const record = requireObject(body, ["expectedVersion", "name"])
  return {
    expectedVersion: parseExpectedVersion(record.expectedVersion),
    name: canonicalize(canonicalizeColumnName, record.name),
  }
}
