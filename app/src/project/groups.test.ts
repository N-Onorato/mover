import { describe, expect, it } from 'vitest'
import type { FurnitureInstance, FurnitureLayout } from '../types/project'
import {
  clickTarget,
  cloneGroups,
  drillTarget,
  groupSelection,
  groupsCoveredBy,
  pruneGroups,
  ungroupSelection,
  widenToGroups,
} from './groups'

const piece = (id: string, groupId: string | null = null): FurnitureInstance => ({
  id,
  definitionId: 'd',
  x: 0,
  y: 0,
  width: 1,
  depth: 1,
  rotation: 0,
  fillColor: '#000',
  label: null,
  locked: false,
  visible: true,
  groupId,
})

const layout = (...ids: string[]): FurnitureLayout => ({ id: 'L', name: 'L', furnitureInstances: ids.map((id) => piece(id)) })
const ids = (l: FurnitureLayout) => l.furnitureInstances.map((f) => f.id)

describe('groups', () => {
  it('groups the selection and keeps members adjacent at the topmost slot', () => {
    const l = groupSelection(layout('a', 'b', 'c', 'd'), ['a', 'c'], 'G')!
    expect(ids(l)).toEqual(['b', 'a', 'c', 'd'])
    expect(l.groups).toEqual([{ id: 'G', name: 'Group 1', parentId: null }])
    expect(l.furnitureInstances.filter((f) => f.groupId === 'G').map((f) => f.id)).toEqual(['a', 'c'])
  })

  it('clicks select the outermost group, then stay inside an entered group', () => {
    let l = groupSelection(layout('a', 'b', 'c'), ['a', 'b'], 'G1')!
    l = groupSelection(l, ['a', 'b', 'c'], 'G2')!
    expect(clickTarget(l, 'a', [])).toEqual(['a', 'b', 'c'])
    expect(drillTarget(l, 'a', ['a', 'b', 'c'])).toEqual(['a', 'b'])
    expect(drillTarget(l, 'a', ['a', 'b'])).toEqual(['a'])
    // Inside G1 with "a" selected, clicking "b" picks just "b".
    expect(clickTarget(l, 'b', ['a'])).toEqual(['b'])
    // Inside G2 with G1 selected, clicking "c" picks "c".
    expect(clickTarget(l, 'c', ['a', 'b'])).toEqual(['c'])
    expect(widenToGroups(l, ['b'])).toEqual(['a', 'b', 'c'])
  })

  it('refuses to nest deeper than three levels', () => {
    let l = layout('a', 'b')
    l = groupSelection(l, ['a'], 'G1')!
    l = groupSelection(l, ['a'], 'G2')!
    l = groupSelection(l, ['a'], 'G3')!
    expect(groupSelection(l, ['a'], 'G4')).toBeNull()
    expect(groupSelection(l, ['a', 'b'], 'G4')).toBeNull()
  })

  it('ungroups covered groups into their parent', () => {
    let l = groupSelection(layout('a', 'b', 'c'), ['a', 'b'], 'G1')!
    l = groupSelection(l, ['a', 'b', 'c'], 'G2')!
    l = ungroupSelection(l, ['a', 'b', 'c'])!
    expect(l.groups).toEqual([{ id: 'G1', name: 'Group 1', parentId: null }])
    expect(l.furnitureInstances.map((f) => f.groupId)).toEqual(['G1', 'G1', null])
    expect(ungroupSelection(l, ['c'])).toBeNull()
  })

  it('prunes empty groups and dangling ids', () => {
    const l = groupSelection(layout('a', 'b'), ['a'], 'G')!
    const gone = pruneGroups({ ...l, furnitureInstances: [piece('b'), piece('x', 'missing')] })
    expect(gone.groups).toEqual([])
    expect(gone.furnitureInstances[1].groupId).toBeNull()
    expect(pruneGroups(l)).toBe(l)
  })

  it('clones only whole groups for a paste', () => {
    const l = groupSelection(layout('a', 'b', 'c'), ['a', 'b'], 'G')!
    expect(groupsCoveredBy(l, ['a'])).toEqual([])
    const { groups, remap } = cloneGroups(groupsCoveredBy(l, ['a', 'b']), l.groups!)
    expect(groups[0].id).not.toBe('G')
    expect(remap('G')).toBe(groups[0].id)
    expect(cloneGroups([], l.groups!).remap('G')).toBe('G')
    expect(cloneGroups([], []).remap('G')).toBeNull()
  })
})
