// Limits use Unicode code points to match backend validation exactly.
export const TASK_TITLE_MAX_LENGTH = 80
export const TASK_DETAILS_MAX_LENGTH = 600
export const COLUMN_NAME_MAX_LENGTH = 30

export interface BoardTask {
  id: string
  title: string
  details: string
  position: number
}

export interface BoardColumn {
  id: string
  name: string
  position: number
  tasks: BoardTask[]
}

export interface FamilyBoard {
  id: 1
  version: number
  columns: BoardColumn[]
}

export interface TaskMoveTarget {
  targetColumnId: string
  targetIndex: number
}

export function countCodePoints(value: string): number {
  return Array.from(value).length
}

export function canonicalText(value: string): string {
  return value.normalize('NFC').trim()
}

export function getTaskMoveTarget(
  columns: BoardColumn[],
  activeTaskId: string,
  overId: string,
): TaskMoveTarget | undefined {
  const sourceColumn = columns.find((column) =>
    column.tasks.some((task) => task.id === activeTaskId),
  )
  if (sourceColumn === undefined || activeTaskId === overId) return undefined

  const targetColumn = columns.find(
    (column) =>
      column.id === overId || column.tasks.some((task) => task.id === overId),
  )
  if (targetColumn === undefined) return undefined

  const destinationWithoutMoved = targetColumn.tasks.filter(
    (task) => task.id !== activeTaskId,
  )
  const overTaskIndex = targetColumn.tasks.findIndex(
    (task) => task.id === overId,
  )
  const targetIndex =
    overTaskIndex === -1
      ? destinationWithoutMoved.length
      : Math.min(overTaskIndex, destinationWithoutMoved.length)

  const sourceIds = sourceColumn.tasks.map((task) => task.id)
  if (sourceColumn.id === targetColumn.id) {
    const finalIds = destinationWithoutMoved.map((task) => task.id)
    finalIds.splice(targetIndex, 0, activeTaskId)
    if (finalIds.every((taskId, index) => taskId === sourceIds[index])) {
      return undefined
    }
  }

  return { targetColumnId: targetColumn.id, targetIndex }
}

/** Short relative phrase such as "Just now" or "5 minutes ago". */
export function formatLastActive(timestamp: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000))
  if (seconds < 60) return 'Just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + (minutes === 1 ? ' minute ago' : ' minutes ago')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago')
  const days = Math.floor(hours / 24)
  return days + (days === 1 ? ' day ago' : ' days ago')
}

/**
 * Predicts the board after a move so the interface can respond immediately.
 * Positions are renumbered 0..n-1 per column, matching the server invariant.
 * The server stays authoritative: its response replaces this prediction.
 */
export function applyTaskMove(
  board: FamilyBoard,
  taskId: string,
  target: TaskMoveTarget,
): FamilyBoard {
  const moving = board.columns
    .flatMap((column) => column.tasks)
    .find((task) => task.id === taskId)
  if (moving === undefined) return board
  if (!board.columns.some((column) => column.id === target.targetColumnId)) {
    return board
  }

  return {
    ...board,
    columns: board.columns.map((column) => {
      const remaining = column.tasks.filter((task) => task.id !== taskId)
      const nextTasks =
        column.id === target.targetColumnId
          ? [
              ...remaining.slice(0, target.targetIndex),
              moving,
              ...remaining.slice(target.targetIndex),
            ]
          : remaining
      return {
        ...column,
        tasks: nextTasks.map((task, position) => ({ ...task, position })),
      }
    }),
  }
}
