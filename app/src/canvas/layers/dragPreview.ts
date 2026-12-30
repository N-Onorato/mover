import type { FurnitureInstance, InteriorWall, Point, ReferenceImage } from '../../types/project'
import type { DragState } from '../../store/uiStore'
import { KINDS, type EntityKind, type EntityTypes } from '../../entities/kinds'

// Live-preview substitution while a drag is in progress: the store isn't
// mutated until pointer-up, so layers render the entity with the drag applied.
// Shared by the entity layers and HighlightLayer so they can't disagree.

/** The selection-wide move/rotate preview, for any kind. */
export function withMoveRotatePreview<K extends EntityKind>(
  kind: K,
  e: EntityTypes[K],
  drag: DragState | null,
): EntityTypes[K] {
  if ((drag?.kind !== 'multi' && drag?.kind !== 'multiRotate') || !drag.ids.includes(e.id)) return e
  const def = KINDS[kind]
  return drag.kind === 'multi' ? def.translate(e, drag.dx, drag.dy) : def.rotate(e, drag.pivot, drag.delta)
}

export function withFurnitureDragPreview(f: FurnitureInstance, drag: DragState | null): FurnitureInstance {
  if (drag?.kind === 'furnitureResize' && drag.id === f.id) {
    return { ...f, x: drag.currentX, y: drag.currentY, width: drag.currentWidth, depth: drag.currentDepth }
  }
  if (drag?.kind === 'furnitureRotate' && drag.id === f.id) return { ...f, rotation: drag.currentRotation }
  if (drag?.kind === 'furnitureRadius' && drag.id === f.id) return { ...f, cornerRadius: drag.current }
  return withMoveRotatePreview('furniture', f, drag)
}

export function withImageDragPreview(img: ReferenceImage, drag: DragState | null): ReferenceImage {
  return withMoveRotatePreview('referenceImage', img, drag)
}

export function wallEndpointsWithDragPreview(w: InteriorWall, drag: DragState | null): { a: Point; b: Point } {
  if (drag?.kind === 'interiorWallEndpoint' && drag.wallId === w.id) return { a: drag.currentA, b: drag.currentB }
  return withMoveRotatePreview('interiorWall', w, drag)
}
