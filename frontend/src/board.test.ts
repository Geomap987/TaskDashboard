import { describe, expect, it } from 'vitest'
import { initialColumns, moveTask } from './board'

describe('moveTask', () => {
  it('moves a task into another column without mutating the initial data', () => {
    const result = moveTask(initialColumns, 'task-feed-cat', 'doing')

    expect(result[0].tasks.map((task) => task.id)).not.toContain('task-feed-cat')
    expect(result[1].tasks.at(-1)?.id).toBe('task-feed-cat')
    expect(initialColumns[0].tasks[0].id).toBe('task-feed-cat')
  })

  it('reorders tasks within a column', () => {
    const result = moveTask(initialColumns, 'task-feed-cat', 'task-set-table')

    expect(result[0].tasks.map((task) => task.id)).toEqual([
      'task-set-table',
      'task-feed-cat',
      'task-clothes-away',
    ])
  })

  it('returns the same board for an unknown target', () => {
    expect(moveTask(initialColumns, 'task-feed-cat', 'missing')).toBe(initialColumns)
  })
})
