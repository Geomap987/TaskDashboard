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
