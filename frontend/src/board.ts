// Limits are intentionally centralized so validation and UI hints stay consistent.
export const TASK_TITLE_MAX_LENGTH = 80
export const TASK_DETAILS_MAX_LENGTH = 600
export const COLUMN_NAME_MAX_LENGTH = 30

export interface BoardTask {
  id: string
  title: string
  details: string
}

export interface BoardColumn {
  id: string
  title: string
  tasks: BoardTask[]
}

export const initialColumns: BoardColumn[] = [
  {
    id: 'to-do',
    title: 'To Do',
    tasks: [
      {
        id: 'task-feed-cat',
        title: 'Feed the cat',
        details: 'Fill the food bowl to the line and give the cat fresh water.',
      },
      {
        id: 'task-set-table',
        title: 'Set the table',
        details: 'Put out plates, cups, forks, and napkins before dinner.',
      },
      {
        id: 'task-clothes-away',
        title: 'Put clean clothes away',
        details: 'Fold the clean clothes and place them in the right drawers.',
      },
    ],
  },
  {
    id: 'doing',
    title: 'Doing',
    tasks: [
      {
        id: 'task-water-plants',
        title: 'Water the plants',
        details: 'Give each windowsill plant a small cup of water.',
      },
      {
        id: 'task-reading-corner',
        title: 'Tidy the reading corner',
        details: 'Put books on the shelf and cushions back in their places.',
      },
    ],
  },
  {
    id: 'check-together',
    title: 'Check Together',
    tasks: [
      {
        id: 'task-school-bag',
        title: 'Pack the school bag',
        details: 'Check for homework, a library book, and a water bottle.',
      },
    ],
  },
  {
    id: 'done',
    title: 'Done',
    tasks: [
      {
        id: 'task-toys-away',
        title: 'Put toys away',
        details: 'Return blocks, games, and art supplies to their boxes.',
      },
      {
        id: 'task-recycling',
        title: 'Sort the recycling',
        details: 'Put paper, cans, and bottles in the correct bins.',
      },
    ],
  },
]

export function createTask(title: string, details: string): BoardTask {
  return {
    id: `task-${crypto.randomUUID()}`,
    title,
    details,
  }
}

export function moveTask(
  columns: BoardColumn[],
  activeTaskId: string,
  overId: string,
): BoardColumn[] {
  const sourceColumnIndex = columns.findIndex((column) =>
    column.tasks.some((task) => task.id === activeTaskId),
  )
  if (sourceColumnIndex === -1 || activeTaskId === overId) return columns

  const targetColumnIndex = columns.findIndex(
    (column) =>
      column.id === overId || column.tasks.some((task) => task.id === overId),
  )
  if (targetColumnIndex === -1) return columns

  const sourceTaskIndex = columns[sourceColumnIndex].tasks.findIndex(
    (task) => task.id === activeTaskId,
  )
  const targetTaskIndex = columns[targetColumnIndex].tasks.findIndex(
    (task) => task.id === overId,
  )

  const nextColumns = columns.map((column) => ({
    ...column,
    tasks: [...column.tasks],
  }))
  const [movedTask] = nextColumns[sourceColumnIndex].tasks.splice(sourceTaskIndex, 1)

  const insertionIndex =
    targetTaskIndex === -1
      ? nextColumns[targetColumnIndex].tasks.length
      : targetTaskIndex

  nextColumns[targetColumnIndex].tasks.splice(insertionIndex, 0, movedTask)
  return nextColumns
}
