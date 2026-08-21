import { describe, expect, it } from 'vitest'
import {
  canonicalText,
  countCodePoints,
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
