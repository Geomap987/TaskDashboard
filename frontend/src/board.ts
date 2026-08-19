// Limits are intentionally centralized so validation and UI hints stay consistent.
export const CARD_TITLE_MAX_LENGTH = 80
export const CARD_DETAILS_MAX_LENGTH = 600
export const COLUMN_NAME_MAX_LENGTH = 30

export interface BoardCard {
  id: string
  title: string
  details: string
}

export interface BoardColumn {
  id: string
  title: string
  cards: BoardCard[]
}

export const initialColumns: BoardColumn[] = [
  {
    id: 'backlog',
    title: 'Backlog',
    cards: [
      {
        id: 'card-research',
        title: 'Research customer onboarding',
        details: 'Review recent feedback and identify the three biggest points of friction.',
      },
      {
        id: 'card-metrics',
        title: 'Define launch metrics',
        details: 'Align on adoption, activation, and retention targets for the first month.',
      },
    ],
  },
  {
    id: 'planned',
    title: 'Planned',
    cards: [
      {
        id: 'card-copy',
        title: 'Draft announcement copy',
        details: 'Prepare launch messaging for the website and customer newsletter.',
      },
      {
        id: 'card-analytics',
        title: 'Set up product analytics',
        details: 'Map the critical funnel events and confirm naming with engineering.',
      },
    ],
  },
  {
    id: 'in-progress',
    title: 'In Progress',
    cards: [
      {
        id: 'card-checkout',
        title: 'Polish checkout flow',
        details: 'Resolve the remaining UI review notes across desktop and mobile.',
      },
      {
        id: 'card-assets',
        title: 'Create launch assets',
        details: 'Finalize product screenshots and the feature overview graphic.',
      },
    ],
  },
  {
    id: 'review',
    title: 'Review',
    cards: [
      {
        id: 'card-qa',
        title: 'Complete release QA',
        details: 'Run the release checklist in the supported browser and mobile viewport.',
      },
    ],
  },
  {
    id: 'done',
    title: 'Done',
    cards: [
      {
        id: 'card-brief',
        title: 'Approve launch brief',
        details: 'Scope, owners, timeline, and final launch date are confirmed.',
      },
      {
        id: 'card-pricing',
        title: 'Confirm pricing',
        details: 'Pricing page language and plan limits are approved.',
      },
    ],
  },
]

export function createCard(title: string, details: string): BoardCard {
  return {
    id: `card-${crypto.randomUUID()}`,
    title,
    details,
  }
}

export function moveCard(
  columns: BoardColumn[],
  activeCardId: string,
  overId: string,
): BoardColumn[] {
  const sourceColumnIndex = columns.findIndex((column) =>
    column.cards.some((card) => card.id === activeCardId),
  )
  if (sourceColumnIndex === -1 || activeCardId === overId) return columns

  const targetColumnIndex = columns.findIndex(
    (column) =>
      column.id === overId || column.cards.some((card) => card.id === overId),
  )
  if (targetColumnIndex === -1) return columns

  const sourceCardIndex = columns[sourceColumnIndex].cards.findIndex(
    (card) => card.id === activeCardId,
  )
  const targetCardIndex = columns[targetColumnIndex].cards.findIndex(
    (card) => card.id === overId,
  )

  const nextColumns = columns.map((column) => ({
    ...column,
    cards: [...column.cards],
  }))
  const [movedCard] = nextColumns[sourceColumnIndex].cards.splice(sourceCardIndex, 1)

  const insertionIndex =
    targetCardIndex === -1
      ? nextColumns[targetColumnIndex].cards.length
      : targetCardIndex

  nextColumns[targetColumnIndex].cards.splice(insertionIndex, 0, movedCard)
  return nextColumns
}
