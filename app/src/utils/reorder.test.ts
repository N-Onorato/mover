import { describe, expect, it } from 'vitest'
import { moveBlock, moveNextTo } from './reorder'
import { useProjectStore } from '../store/projectStore'
import { activeFurnitureInstances } from '../project/layouts'
import type { FurnitureInstance } from '../types/project'

const ids = (list: { id: string }[]) => list.map((x) => x.id).join('')
const abcd = [...'abcd'].map((id) => ({ id }))

describe('moveNextTo', () => {
  it('moves an item before or after a target', () => {
    expect(ids(moveNextTo(abcd, 'a', 'c', true))).toBe('bcad')
    expect(ids(moveNextTo(abcd, 'd', 'b', false))).toBe('adbc')
  })

  it('returns the same array when nothing changes', () => {
    expect(moveNextTo(abcd, 'b', 'a', true)).toBe(abcd)
    expect(moveNextTo(abcd, 'a', 'zz', true)).toBe(abcd)
  })
})

describe('reorderEntities', () => {
  it('reorders furniture within the active layout', () => {
    const f = (id: string) => ({ id }) as FurnitureInstance
    useProjectStore.setState((s) => ({
      project: {
        ...s.project,
        furnitureLayouts: [{ id: 'l1', name: 'A', furnitureInstances: [f('a'), f('b'), f('c')] }],
        activeFurnitureLayoutId: 'l1',
      },
    }))
    useProjectStore.getState().reorderEntities('furniture', ['a'], ['c'], true)
    expect(ids(activeFurnitureInstances(useProjectStore.getState().project))).toBe('bca')
  })
})

describe('moveBlock', () => {
  it('moves a block in front of another block', () => {
    const list = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }))
    expect(moveBlock(list, ['a', 'b'], ['c', 'd'], true).map((x) => x.id)).toEqual(['c', 'd', 'a', 'b', 'e'])
    expect(moveBlock(list, ['d', 'e'], ['a', 'b'], false).map((x) => x.id)).toEqual(['d', 'e', 'a', 'b', 'c'])
  })
})
