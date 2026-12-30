import type { Project } from '../types/project'
import { type AnyEntity, type EntityWriter, type LayerKey } from '../entities/kinds'
import { activeFurnitureInstances } from '../project/layouts'

export interface ObjectRow {
  item: AnyEntity
  name: string
  depth: number
  /** Walls follow their room, so they get no toggles or rename. */
  editable: boolean
  /** Dot beside the name: the object's colours, or the image itself. */
  swatch: { fill: string; stroke?: string } | { src: string }
}

export interface ObjectGroup {
  layer: LayerKey
  label: string
  rows: ObjectRow[]
}

/** Layers-panel groups, each listed top of paint order first like Figma.
 * Interior walls nest under their room. */
export function objectGroups(project: Project, defName: (defId: string) => string | undefined): ObjectGroup[] {
  const furniture = activeFurnitureInstances(project)
    .map((f): ObjectRow => ({
      item: { kind: 'furniture', entity: f },
      name: f.label || defName(f.definitionId) || 'Furniture',
      depth: 0,
      editable: true,
      swatch: { fill: f.fillColor },
    }))
    .reverse()
  const rooms = project.rooms
    .flatMap((r, i): ObjectRow[] => [
      { item: { kind: 'room', entity: r }, name: r.name || `Room ${i + 1}`, depth: 0, editable: true, swatch: { fill: r.fillColor, stroke: r.wallColor } },
      ...project.interiorWalls
        .filter((w) => w.roomId === r.id)
        .map((w): ObjectRow => ({ item: { kind: 'interiorWall', entity: w }, name: 'Wall', depth: 1, editable: false, swatch: { fill: r.wallColor } })),
    ])
  // Reverse room order but keep each room's walls under it.
  const roomBlocks: ObjectRow[][] = []
  for (const row of rooms) {
    if (row.depth === 0) roomBlocks.unshift([row])
    else roomBlocks[0].push(row)
  }
  const images = project.referenceImages
    .map((img): ObjectRow => ({ item: { kind: 'referenceImage', entity: img }, name: img.name, depth: 0, editable: true, swatch: { src: img.src } }))
    .reverse()
  return [
    { layer: 'furniture', label: 'Furniture', rows: furniture },
    { layer: 'rooms', label: 'Rooms', rows: roomBlocks.flat() },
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

