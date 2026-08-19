import { describe, expect, it } from 'vitest'
import { initialColumns, moveCard } from './board'

describe('moveCard', () => {
  it('moves a card into another column without mutating the initial data', () => {
    const result = moveCard(initialColumns, 'card-research', 'in-progress')

    expect(result[0].cards.map((card) => card.id)).not.toContain('card-research')
    expect(result[2].cards.at(-1)?.id).toBe('card-research')
    expect(initialColumns[0].cards[0].id).toBe('card-research')
  })

  it('reorders cards within a column', () => {
    const result = moveCard(initialColumns, 'card-research', 'card-metrics')

    expect(result[0].cards.map((card) => card.id)).toEqual([
      'card-metrics',
      'card-research',
    ])
  })

  it('returns the same board for an unknown target', () => {
    expect(moveCard(initialColumns, 'card-research', 'missing')).toBe(initialColumns)
  })
})
