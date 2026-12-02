import { describe, expect, it } from 'vitest'
import {
  applyTaskMove,
  canonicalText,
  countCodePoints,
  formatLastActive,
  getTaskMoveTarget,
  type BoardColumn,
} from './board'

const columns: BoardColumn[] = [
  {
    id: 'to-do',
    name: 'To Do',
    position: 0,
    tasks: [
      { id: 'first', title: 'First', details: '', position: 0 },
      { id: 'second', title: 'Second', details: '', position: 1 },
      { id: 'third', title: 'Third', details: '', position: 2 },
    ],
  },
  {
    id: 'doing',
    name: 'Doing',
    position: 1,
    tasks: [{ id: 'fourth', title: 'Fourth', details: '', position: 0 }],
  },
]

describe('getTaskMoveTarget', () => {
  it('calculates a cross-column task index', () => {
    expect(getTaskMoveTarget(columns, 'first', 'fourth')).toEqual({
      targetColumnId: 'doing',
      targetIndex: 0,
    })
    expect(getTaskMoveTarget(columns, 'first', 'doing')).toEqual({
      targetColumnId: 'doing',
      targetIndex: 1,
    })
  })

  it('calculates an index after removing the task from its current column', () => {
    expect(getTaskMoveTarget(columns, 'first', 'second')).toEqual({
      targetColumnId: 'to-do',
      targetIndex: 1,
    })
    expect(getTaskMoveTarget(columns, 'third', 'first')).toEqual({
      targetColumnId: 'to-do',
      targetIndex: 0,
    })
  })

  it('ignores missing targets and moves that would not change order', () => {
    expect(getTaskMoveTarget(columns, 'first', 'missing')).toBeUndefined()
    expect(getTaskMoveTarget(columns, 'first', 'first')).toBeUndefined()
  })
})

describe('shared text rules', () => {
  it('counts Unicode code points rather than UTF-16 code units', () => {
    expect('😀'.repeat(80)).toHaveLength(160)
    expect(countCodePoints('😀'.repeat(80))).toBe(80)
  })

  it('normalizes to NFC and trims surrounding whitespace', () => {
    expect(canonicalText('  Cafe\u0301  ')).toBe('Café')
  })
})

describe('formatLastActive', () => {
  it('describes recent and older activity in plain words', () => {
    const now = 10_000_000_000
    expect(formatLastActive(now - 5_000, now)).toBe('Just now')
    expect(formatLastActive(now + 5_000, now)).toBe('Just now')
    expect(formatLastActive(now - 60_000, now)).toBe('1 minute ago')
    expect(formatLastActive(now - 5 * 60_000, now)).toBe('5 minutes ago')
    expect(formatLastActive(now - 3_600_000, now)).toBe('1 hour ago')
    expect(formatLastActive(now - 26 * 3_600_000, now)).toBe('1 day ago')
    expect(formatLastActive(now - 72 * 3_600_000, now)).toBe('3 days ago')
  })
})

describe('applyTaskMove', () => {
  const task = (id: string, position: number) => ({
    id,
    title: id,
    details: '',
    position,
  })
  const board = {
    id: 1 as const,
    version: 3,
    columns: [
      { id: 'a', name: 'A', position: 0, tasks: [task('t1', 0), task('t2', 1), task('t3', 2)] },
      { id: 'b', name: 'B', position: 1, tasks: [task('t4', 0)] },
    ],
  }
  const ids = (columnIndex: number, result = board) =>
    result.columns[columnIndex]!.tasks.map((item) => `${item.id}:${item.position}`)

  it('moves across columns with contiguous positions and keeps the version', () => {
    const result = applyTaskMove(board, 't1', { targetColumnId: 'b', targetIndex: 0 })
    expect(ids(0, result)).toEqual(['t2:0', 't3:1'])
    expect(ids(1, result)).toEqual(['t1:0', 't4:1'])
    expect(result.version).toBe(3)
    expect(ids(0)).toEqual(['t1:0', 't2:1', 't3:2'])
  })

  it('reorders within a column', () => {
    const result = applyTaskMove(board, 't1', { targetColumnId: 'a', targetIndex: 2 })
    expect(ids(0, result)).toEqual(['t2:0', 't3:1', 't1:2'])
  })

  it('ignores unknown tasks and columns', () => {
    expect(applyTaskMove(board, 'nope', { targetColumnId: 'b', targetIndex: 0 })).toBe(board)
    expect(applyTaskMove(board, 't1', { targetColumnId: 'zzz', targetIndex: 0 })).toBe(board)
  })
})
