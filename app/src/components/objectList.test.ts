import { describe, expect, it, vi } from 'vitest'
import { objectGroups, patchObject } from './objectList'
import type { EntityWriter } from '../entities/kinds'
import type { FurnitureInstance, InteriorWall, Project, Room } from '../types/project'

const room = (id: string, name = ''): Room => ({
  id, name, points: [], wallThickness: 4, fillColor: '', wallColor: '', locked: false, visible: true,
})
const wall = (id: string, roomId: string): InteriorWall => ({
  id, roomId, a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, thickness: 4, locked: false, visible: true,
})
const furn = (id: string, label: string | null): FurnitureInstance => ({
  id, definitionId: 'sofa', x: 0, y: 0, width: 1, depth: 1, rotation: 0, fillColor: '', label, locked: false, visible: true,
})

const project = {
  rooms: [room('r1', 'Kitchen'), room('r2')],
  interiorWalls: [wall('w1', 'r1'), wall('w2', 'r2')],
  referenceImages: [],
  furnitureLayouts: [{ id: 'l1', name: 'A', furnitureInstances: [furn('f1', null), furn('f2', 'Couch')] }],
  activeFurnitureLayoutId: 'l1',
} as unknown as Project

describe('objectGroups', () => {
  const [furniture, rooms] = objectGroups(project, (id) => (id === 'sofa' ? 'Sofa' : undefined))
  const summary = (rows: typeof rooms.rows) => rows.map((r) => `${'  '.repeat(r.depth)}${r.name}`)

  it('lists top of paint order first, naming unlabeled furniture by its definition', () => {
    expect(summary(furniture.rows)).toEqual(['Couch', 'Sofa'])
  })

  it('nests walls under their room and numbers unnamed rooms', () => {
    expect(summary(rooms.rows)).toEqual(['Room 2', '  Wall', 'Kitchen', '  Wall'])
    expect(rooms.rows.filter((r) => r.editable).map((r) => r.item?.kind)).toEqual(['room', 'room'])
  })
})

describe('patchObject', () => {
  it('writes a furniture rename as its label', () => {
    const store = { updateFurniture: vi.fn() } as unknown as EntityWriter
    patchObject(store, { kind: 'furniture', entity: furn('f1', null) }, { name: 'Couch' })
    expect(store.updateFurniture).toHaveBeenCalledWith('f1', { label: 'Couch' })
  })
})

describe('furniture groups', () => {
  it('nests pieces under their groups, ordered by topmost piece', () => {
    const p = {
      ...project,
      furnitureLayouts: [
        {
          id: 'l1',
          name: 'A',
          groups: [
            { id: 'g1', name: 'Dining', parentId: null },
            { id: 'g2', name: 'Chairs', parentId: 'g1' },
          ],
          furnitureInstances: [
            { ...furn('c1', 'Chair 1'), groupId: 'g2' },
            { ...furn('t', 'Table'), groupId: 'g1' },
            furn('s', 'Sofa'),
            { ...furn('c2', 'Chair 2'), groupId: 'g2' },
          ],
        },
      ],
    } as unknown as Project
    const [furniture] = objectGroups(p, () => undefined)
    expect(furniture.rows.map((r) => `${'  '.repeat(r.depth)}${r.name}`)).toEqual([
      'Dining',
      '  Chairs',
      '    Chair 2',
      '    Chair 1',
      '  Table',
      'Sofa',
    ])
    expect(furniture.rows[0].ids.sort()).toEqual(['c1', 'c2', 't'])
    expect(furniture.rows[2].parents).toEqual(['g1', 'g2'])
  })
})
