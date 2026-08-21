import { randomUUID } from "node:crypto"

import { and, asc, eq, max, ne, sql } from "drizzle-orm"

import type { DatabaseContext } from "../database/database.js"
import { boardColumns, boards, tasks } from "../database/schema.js"
import { columnNameComparisonKey } from "../domain/validation.js"
import type {
  CreateTaskCommand,
  EditTaskCommand,
  MoveTaskCommand,
  RenameColumnCommand,
  VersionCommand,
} from "./input.js"
import {
  notFoundError,
  validationError,
  versionConflictError,
} from "./errors.js"

const SQLITE_MAX_INTEGER = 9_223_372_036_854_775_807n

type BoardDatabase = DatabaseContext["db"]
type BoardTransaction = Parameters<Parameters<BoardDatabase["transaction"]>[0]>[0]

interface OrderedTaskRow {
  id: string
  columnId: string
  title: string
  details: string
  position: number
  createdAt: number
  updatedAt: number
}

export interface TaskView {
  id: string
  title: string
  details: string
  position: number
}

export interface ColumnView {
  id: string
  name: string
  position: number
  tasks: TaskView[]
}

export interface BoardView {
  id: 1
  version: number
  columns: ColumnView[]
}

function loadTasksInColumn(
  database: BoardDatabase | BoardTransaction,
  columnId: string,
): OrderedTaskRow[] {
  return database
    .select({
      id: tasks.id,
      columnId: tasks.columnId,
      title: tasks.title,
      details: tasks.details,
      position: tasks.position,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
    })
    .from(tasks)
    .where(eq(tasks.columnId, columnId))
    .orderBy(asc(tasks.position), asc(tasks.id))
    .all()
}

function requireContiguous(rows: readonly OrderedTaskRow[], columnId: string): void {
  for (const [expectedPosition, row] of rows.entries()) {
    if (row.position !== expectedPosition) {
      throw new Error(`Task ordering is invalid in column ${columnId}`)
    }
  }
}

function requireColumn(
  transaction: BoardTransaction,
  columnId: string,
): void {
  const column = transaction
    .select({ id: boardColumns.id })
    .from(boardColumns)
    .where(and(eq(boardColumns.id, columnId), eq(boardColumns.boardId, 1)))
    .get()
  if (column === undefined) throw notFoundError("Column")
}

function incrementVersion(
  transaction: BoardTransaction,
  expectedVersion: number,
  now: number,
): number {
  const updated = transaction
    .update(boards)
    .set({
      version: sql`${boards.version} + 1`,
      updatedAt: sql`max(${boards.updatedAt}, ${now})`,
    })
    .where(and(eq(boards.id, 1), eq(boards.version, expectedVersion)))
    .returning({ version: boards.version })
    .get()
  if (updated === undefined) throw versionConflictError()
  return updated.version
}

function stageAndApplyFinalOrder(
  transaction: BoardTransaction,
  affectedRows: readonly OrderedTaskRow[],
  finalRowsByColumn: ReadonlyMap<string, readonly OrderedTaskRow[]>,
  deletedTaskId: string | undefined,
  now: number,
): void {
  const maxPositionRow = transaction
    .select({ value: max(tasks.position) })
    .from(tasks)
    .get()
  const maxPosition = maxPositionRow?.value ?? -1
  if (!Number.isSafeInteger(maxPosition)) {
    throw new Error("Task positions exceed the supported integer range")
  }

  const affectedCount = affectedRows.length
  const tempBase = BigInt(maxPosition) + BigInt(affectedCount) + 1n
  const highestTemporaryPosition = tempBase + BigInt(Math.max(affectedCount - 1, 0))
  if (
    highestTemporaryPosition > SQLITE_MAX_INTEGER ||
    highestTemporaryPosition > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error("Temporary task positions exceed the supported integer range")
  }

  const originalById = new Map(affectedRows.map((row) => [row.id, row]))
  for (const [ordinal, row] of affectedRows.entries()) {
    transaction
      .update(tasks)
      .set({ position: Number(tempBase + BigInt(ordinal)) })
      .where(eq(tasks.id, row.id))
      .run()
  }

  if (deletedTaskId !== undefined) {
    transaction.delete(tasks).where(eq(tasks.id, deletedTaskId)).run()
  }

  for (const [columnId, finalRows] of finalRowsByColumn) {
    for (const [position, row] of finalRows.entries()) {
      const original = originalById.get(row.id)
      if (original === undefined) {
        throw new Error("Final task ordering contains an unknown task")
      }
      const changed = original.columnId !== columnId || original.position !== position
      transaction
        .update(tasks)
        .set({
          columnId,
          position,
          ...(changed
            ? { updatedAt: Math.max(now, original.updatedAt, original.createdAt) }
            : {}),
        })
        .where(eq(tasks.id, row.id))
        .run()
    }
  }

  for (const columnId of finalRowsByColumn.keys()) {
    requireContiguous(loadTasksInColumn(transaction, columnId), columnId)
  }
}

export class BoardService {
  constructor(private readonly database: BoardDatabase) {}

  readBoard(): BoardView {
    const board = this.database
      .select({ id: boards.id, version: boards.version })
      .from(boards)
      .where(eq(boards.id, 1))
      .get()
    if (board === undefined || board.id !== 1) {
      throw new Error("The singleton board is missing")
    }

    const columns = this.database
      .select({
        id: boardColumns.id,
        name: boardColumns.name,
        position: boardColumns.position,
      })
      .from(boardColumns)
      .where(eq(boardColumns.boardId, 1))
      .orderBy(asc(boardColumns.position))
      .all()

    return {
      id: 1,
      version: board.version,
      columns: columns.map((column) => ({
        ...column,
        tasks: loadTasksInColumn(this.database, column.id).map((task) => ({
          id: task.id,
          title: task.title,
          details: task.details,
          position: task.position,
        })),
      })),
    }
  }

  createTask(command: CreateTaskCommand): BoardView {
    const taskId = `task-${randomUUID()}`
    this.mutate(command.expectedVersion, (transaction, now) => {
      requireColumn(transaction, command.columnId)
      const existingTasks = loadTasksInColumn(transaction, command.columnId)
      requireContiguous(existingTasks, command.columnId)
      transaction
        .insert(tasks)
        .values({
          id: taskId,
          columnId: command.columnId,
          title: command.title,
          details: command.details,
          position: existingTasks.length,
          createdAt: now,
          updatedAt: now,
        })
        .run()
      requireContiguous(loadTasksInColumn(transaction, command.columnId), command.columnId)
    })
    return this.readBoard()
  }

  editTask(taskId: string, command: EditTaskCommand): BoardView {
    this.mutate(command.expectedVersion, (transaction, now) => {
      const result = transaction
        .update(tasks)
        .set({
          title: command.title,
          details: command.details,
          updatedAt: sql`max(${tasks.updatedAt}, ${now})`,
        })
        .where(eq(tasks.id, taskId))
        .returning({ id: tasks.id })
        .get()
      if (result === undefined) throw notFoundError("Task")
    })
    return this.readBoard()
  }

  deleteTask(taskId: string, command: VersionCommand): BoardView {
    this.mutate(command.expectedVersion, (transaction, now) => {
      const task = transaction
        .select({ id: tasks.id, columnId: tasks.columnId })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .get()
      if (task === undefined) throw notFoundError("Task")

      const sourceRows = loadTasksInColumn(transaction, task.columnId)
      requireContiguous(sourceRows, task.columnId)
      const finalRows = sourceRows.filter((row) => row.id !== taskId)
      stageAndApplyFinalOrder(
        transaction,
        sourceRows,
        new Map([[task.columnId, finalRows]]),
        taskId,
        now,
      )
    })
    return this.readBoard()
  }

  moveTask(taskId: string, command: MoveTaskCommand): BoardView {
    this.mutate(command.expectedVersion, (transaction, now) => {
      const movedTask = transaction
        .select({
          id: tasks.id,
          columnId: tasks.columnId,
          title: tasks.title,
          details: tasks.details,
          position: tasks.position,
          createdAt: tasks.createdAt,
          updatedAt: tasks.updatedAt,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .get()
      if (movedTask === undefined) throw notFoundError("Task")
      requireColumn(transaction, command.targetColumnId)

      const sourceRows = loadTasksInColumn(transaction, movedTask.columnId)
      const destinationRows =
        command.targetColumnId === movedTask.columnId
          ? sourceRows
          : loadTasksInColumn(transaction, command.targetColumnId)
      requireContiguous(sourceRows, movedTask.columnId)
      if (destinationRows !== sourceRows) {
        requireContiguous(destinationRows, command.targetColumnId)
      }

      const sourceWithoutMoved = sourceRows.filter((row) => row.id !== taskId)
      const destinationWithoutMoved =
        destinationRows === sourceRows
          ? sourceWithoutMoved
          : destinationRows.filter((row) => row.id !== taskId)
      if (command.targetIndex > destinationWithoutMoved.length) {
        throw validationError(
          `targetIndex must be between 0 and ${destinationWithoutMoved.length}.`,
        )
      }

      const finalDestination = [...destinationWithoutMoved]
      finalDestination.splice(command.targetIndex, 0, movedTask)
      const affectedRows =
        destinationRows === sourceRows
          ? sourceRows
          : [...sourceRows, ...destinationRows]
      const finalRowsByColumn =
        destinationRows === sourceRows
          ? new Map([[movedTask.columnId, finalDestination]])
          : new Map([
              [movedTask.columnId, sourceWithoutMoved],
              [command.targetColumnId, finalDestination],
            ])

      stageAndApplyFinalOrder(
        transaction,
        affectedRows,
        finalRowsByColumn,
        undefined,
        now,
      )
    })
    return this.readBoard()
  }

  renameColumn(columnId: string, command: RenameColumnCommand): BoardView {
    this.mutate(command.expectedVersion, (transaction) => {
      const columns = transaction
        .select({ id: boardColumns.id, name: boardColumns.name })
        .from(boardColumns)
        .where(eq(boardColumns.boardId, 1))
        .all()
      if (!columns.some((column) => column.id === columnId)) {
        throw notFoundError("Column")
      }

      const comparisonKey = columnNameComparisonKey(command.name)
      if (
        columns.some(
          (column) =>
            column.id !== columnId &&
            columnNameComparisonKey(column.name) === comparisonKey,
        )
      ) {
        throw validationError("Column names must be unique.")
      }

      transaction
        .update(boardColumns)
        .set({ name: command.name })
        .where(and(eq(boardColumns.id, columnId), ne(boardColumns.name, command.name)))
        .run()
    })
    return this.readBoard()
  }

  // Callers commit here and then read the board in a separate statement. That
  // pair is only atomic because better-sqlite3 is synchronous, the handler never
  // awaits between the two, and the deployment runs a single instance. Keep all
  // three true: adding an await between mutate() and readBoard(), or running a
  // second instance, would let another commit land in between and return a board
  // newer than the mutation that produced it.
  private mutate(
    expectedVersion: number,
    operation: (transaction: BoardTransaction, now: number) => void,
  ): void {
    const now = Date.now()
    this.database.transaction(
      (transaction) => {
        incrementVersion(transaction, expectedVersion, now)
        operation(transaction, now)
      },
      { behavior: "immediate" },
    )
  }
}
