import type { FurnitureGroup, FurnitureLayout, Project } from '../types/project'
import { type AnyEntity, type EntityWriter, type LayerKey } from '../entities/kinds'
import { activeFurnitureLayout } from '../project/layouts'
import { layoutGroups, nodeLeaves } from '../project/groups'
import type { ProjectStore } from '../store/projectStore'

export type ReorderKind = 'room' | 'furniture' | 'referenceImage'

export interface ObjectRow {
  /** Entity or group id. */
  key: string
  /** The entity, or null for a furniture group row. */
  item: AnyEntity | null
  group?: FurnitureGroup
  /** Entity ids the row stands for: a group's pieces, else just its own. */
  ids: string[]
  name: string
  depth: number
  /** Keys of the rows this one is nested under, for collapsing. */
  parents: string[]
  /** Walls follow their room, so they get no toggles or rename. */
  editable: boolean
  visible: boolean
  locked: boolean
  /** Dot beside the name: the object's colours, the image itself, or a group mark. */
  swatch: { fill: string; stroke?: string } | { src: string } | { group: true }
  /** Rows reorder among siblings: same kind and scope. Walls don't. */
  reorder?: { kind: ReorderKind; scope: string }
}

export interface ObjectGroup {
  layer: LayerKey
  label: string
  rows: ObjectRow[]
}

const entityRow = (
  item: AnyEntity,
  name: string,
  swatch: ObjectRow['swatch'],
  rest: Partial<ObjectRow> = {},
): ObjectRow => ({
  key: item.entity.id,
  item,
  ids: [item.entity.id],
  name,
  depth: 0,
  parents: [],
  editable: true,
  visible: item.entity.visible,
  locked: item.entity.locked,
  swatch,
  ...rest,
})

/** Furniture as a tree of groups, each level top of paint order first. */
function furnitureRows(layout: FurnitureLayout, defName: (defId: string) => string | undefined): ObjectRow[] {
  const groups = layoutGroups(layout)
  const groupIds = new Set(groups.map((g) => g.id))
  const parentKey = (id: string | null | undefined) => (id && groupIds.has(id) ? id : null)
  const order = new Map(layout.furnitureInstances.map((f, i) => [f.id, i]))
  const byId = new Map(layout.furnitureInstances.map((f) => [f.id, f]))
  const rows: ObjectRow[] = []

  const walk = (parentId: string | null, parents: string[]) => {
    const scope = parentId ?? ''
    const kids = [
      ...groups
        .filter((g) => parentKey(g.parentId) === parentId)
        .map((g) => ({ group: g, ids: nodeLeaves(layout, { kind: 'group', id: g.id }) }))
        .filter((k) => k.ids.length > 0),
      ...layout.furnitureInstances.filter((f) => parentKey(f.groupId) === parentId).map((f) => ({ group: undefined, ids: [f.id] })),
    ]
    const top = (ids: string[]) => Math.max(...ids.map((id) => order.get(id)!))
    kids.sort((a, b) => top(b.ids) - top(a.ids))
    for (const { group, ids } of kids) {
      const depth = parents.length
      const reorder = { kind: 'furniture' as const, scope }
      if (group) {
        const pieces = ids.map((id) => byId.get(id)!)
        rows.push({
          key: group.id,
          item: null,
          group,
          ids,
          name: group.name,
          depth,
          parents,
          editable: true,
          visible: pieces.some((f) => f.visible),
          locked: pieces.every((f) => f.locked),
          swatch: { group: true },
          reorder,
        })
        walk(group.id, [...parents, group.id])
      } else {
        const f = byId.get(ids[0])!
        const name = f.label || defName(f.definitionId) || 'Furniture'
        rows.push(entityRow({ kind: 'furniture', entity: f }, name, { fill: f.fillColor }, { depth, parents, reorder }))
      }
    }
  }
  walk(null, [])
  return rows
}

/** Layers-panel groups, each listed top of paint order first like Figma.
 * Interior walls nest under their room; furniture nests in its groups. */
export function objectGroups(project: Project, defName: (defId: string) => string | undefined): ObjectGroup[] {
  const layout = activeFurnitureLayout(project)
  const rooms = project.rooms
    .map((r, i) => [
      entityRow({ kind: 'room', entity: r }, r.name || `Room ${i + 1}`, { fill: r.fillColor, stroke: r.wallColor }, {
        reorder: { kind: 'room', scope: '' },
      }),
      ...project.interiorWalls
        .filter((w) => w.roomId === r.id)
        .map((w) =>
          entityRow({ kind: 'interiorWall', entity: w }, 'Wall', { fill: r.wallColor }, { depth: 1, parents: [r.id], editable: false }),
        ),
    ])
    .reverse()
    .flat()
  const images = project.referenceImages
    .map((img) => entityRow({ kind: 'referenceImage', entity: img }, img.name, { src: img.src }, { reorder: { kind: 'referenceImage', scope: '' } }))
    .reverse()
  return [
    { layer: 'furniture', label: 'Furniture', rows: layout ? furnitureRows(layout, defName) : [] },
    { layer: 'rooms', label: 'Rooms', rows: rooms },
    { layer: 'referenceImages', label: 'Reference Images', rows: images },
  ]
}

type Flags = { visible?: boolean; locked?: boolean; name?: string; fillColor?: string }

/** Writes visibility, lock, fill or a new name; furniture's name is its label. */
export function patchObject(store: EntityWriter, { kind, entity }: AnyEntity, patch: Flags) {
  const { name, ...flags } = patch
  if (kind === 'furniture') store.updateFurniture(entity.id, name === undefined ? flags : { ...flags, label: name })
  else if (kind === 'room') store.updateRoom(entity.id, name === undefined ? flags : { ...flags, name })
  else if (kind === 'referenceImage') {
    const { fillColor: _, ...imageFlags } = flags
    store.updateReferenceImage(entity.id, name === undefined ? imageFlags : { ...imageFlags, name })
  }
}

/** patchObject for any row; a group renames itself and applies flags to its pieces. */
export function patchRow(store: ProjectStore, row: ObjectRow, patch: Flags) {
  if (row.item) return patchObject(store, row.item, patch)
  const { name, ...flags } = patch
  if (name !== undefined) {
    store.updateActiveLayout((l) => ({ ...l, groups: layoutGroups(l).map((g) => (g.id === row.key ? { ...g, name } : g)) }))
  }
  if (Object.keys(flags).length) row.ids.forEach((id) => store.updateFurniture(id, flags))
}
