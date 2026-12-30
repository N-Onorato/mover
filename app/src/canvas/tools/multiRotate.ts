import type { Point } from '../../types/project'
import { angle } from '../../utils/geometry'
import { normalizeDegrees } from '../../entities/geometry'

/** O7 (#47): pure math behind the multi-selection bounding box. Degrees,
 * positive = clockwise on screen. */

/** Snap step for the rotation delta when snapping is effective. */
export const MULTI_ROTATE_SNAP_DEGREES = 15

/** Screen-pixel padding around the selection, so collinear walls (zero
 * height) still get a hittable box. */
export const SELECTION_BOX_PAD_PX = 6

/** Distance from the box's top edge to the rotate handle, in screen pixels. */
export const SELECTION_ROTATE_HANDLE_OFFSET_PX = 24

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** Wraps a rotation delta into (-180, 180]. */
export function normalizeDelta(deg: number): number {
  const d = normalizeDegrees(deg)
  return d > 180 ? d - 360 : d
}

/** Axis-aligned bounds of the points, or null when there are none. */
export function selectionBounds(points: Point[]): Rect | null {
  if (points.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** The bounds grown by a fixed screen-pixel margin; the center is unchanged. */
export function selectionBoxRect(bounds: Rect, ppu: number): Rect {
  const pad = SELECTION_BOX_PAD_PX / ppu
  return { x: bounds.x - pad, y: bounds.y - pad, width: bounds.width + pad * 2, height: bounds.height + pad * 2 }
}

export function rectCenter(r: Rect): Point {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

export function pointInRect(pt: Point, r: Rect): boolean {
  return pt.x >= r.x && pt.x <= r.x + r.width && pt.y >= r.y && pt.y <= r.y + r.height
}

/** A fixed pixel offset above the box's top-mid edge. */
export function selectionRotateHandle(box: Rect, ppu: number): Point {
  return { x: box.x + box.width / 2, y: box.y - SELECTION_ROTATE_HANDLE_OFFSET_PX / ppu }
}

/** Delta implied by the pointer around the pivot: 0 straight above (where the
 * handle sits), increasing clockwise; snaps to MULTI_ROTATE_SNAP_DEGREES. */
export function rotationDeltaFromPointer(pivot: Point, pointer: Point, snap: boolean): number {
  let delta = normalizeDelta(angle(pivot, pointer) + 90)
  if (snap) delta = normalizeDelta(Math.round(delta / MULTI_ROTATE_SNAP_DEGREES) * MULTI_ROTATE_SNAP_DEGREES)
  return delta
}
