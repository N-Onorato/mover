import type { FurnitureInstance, InteriorWall, Point, ReferenceImage } from '../types/project'
import { rectPoints, rotatePoint } from '../utils/geometry'

// Shape math shared by tools, layers and the entity registry. Rotations are
// degrees, positive = clockwise on screen (y grows downward).

type Box = Pick<FurnitureInstance, 'x' | 'y' | 'width' | 'depth'>

/** Center of a furniture instance's unrotated box - its rotation pivot. */
export function furnitureCenter(f: Box): Point {
  return { x: f.x + f.width / 2, y: f.y + f.depth / 2 }
}

/** Rotated corners, TL, TR, BR, BL before rotation. */
export function furnitureCorners(f: Box & Pick<FurnitureInstance, 'rotation'>): Point[] {
  const center = furnitureCenter(f)
  return rectPoints(f.x, f.y, f.width, f.depth).map((p) => rotatePoint(p, center, f.rotation))
}

/** Corner radii: `cornerRadius` of each half-side, so 1 makes an oval. */
export function furnitureRadii(f: Box & Pick<FurnitureInstance, 'cornerRadius'>): { rx: number; ry: number } {
  const t = Math.min(1, Math.max(0, f.cornerRadius ?? 0))
  return { rx: (t * f.width) / 2, ry: (t * f.depth) / 2 }
}

/** Whether `p` is inside the piece, rounded corners included. */
export function pointInFurniture(p: Point, f: Box & Pick<FurnitureInstance, 'rotation' | 'cornerRadius'>): boolean {
  const c = furnitureCenter(f)
  const l = rotatePoint(p, c, -f.rotation)
  const dx = Math.abs(l.x - c.x)
  const dy = Math.abs(l.y - c.y)
  const hw = f.width / 2
  const hd = f.depth / 2
  if (dx > hw || dy > hd) return false
  const { rx, ry } = furnitureRadii(f)
  const ex = dx - (hw - rx)
  const ey = dy - (hd - ry)
  return ex <= 0 || ey <= 0 || (ex / rx) ** 2 + (ey / ry) ** 2 <= 1
}

export function imageCorners(img: Pick<ReferenceImage, 'x' | 'y' | 'width' | 'height' | 'rotation'>): Point[] {
  const center = { x: img.x + img.width / 2, y: img.y + img.height / 2 }
  return rectPoints(img.x, img.y, img.width, img.height).map((p) => rotatePoint(p, center, img.rotation))
}

/** Wraps degrees into [0, 360). */
export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360
}

export function translatePoints(points: Point[], dx: number, dy: number): Point[] {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

export function rotatePoints(points: Point[], pivot: Point, delta: number): Point[] {
  return points.map((p) => rotatePoint(p, pivot, delta))
}

export function rotateInteriorWall(
  w: Pick<InteriorWall, 'a' | 'b'>,
  pivot: Point,
  delta: number,
): Pick<InteriorWall, 'a' | 'b'> {
  return { a: rotatePoint(w.a, pivot, delta), b: rotatePoint(w.b, pivot, delta) }
}

/** The center orbits the pivot and the piece's own rotation advances by delta. */
export function rotateFurniture(
  f: Box & Pick<FurnitureInstance, 'rotation'>,
  pivot: Point,
  delta: number,
): Pick<FurnitureInstance, 'x' | 'y' | 'rotation'> {
  const center = rotatePoint(furnitureCenter(f), pivot, delta)
  return { x: center.x - f.width / 2, y: center.y - f.depth / 2, rotation: normalizeDegrees(f.rotation + delta) }
}

/** Calibration points are world-space, so they orbit with the photo. */
export function rotateImage(
  img: Pick<ReferenceImage, 'x' | 'y' | 'width' | 'height' | 'rotation' | 'calibration'>,
  pivot: Point,
  delta: number,
): Pick<ReferenceImage, 'x' | 'y' | 'rotation' | 'calibration'> {
  const center = rotatePoint({ x: img.x + img.width / 2, y: img.y + img.height / 2 }, pivot, delta)
  return {
    x: center.x - img.width / 2,
    y: center.y - img.height / 2,
    rotation: normalizeDegrees(img.rotation + delta),
    calibration: img.calibration
      ? {
          ...img.calibration,
          p1: rotatePoint(img.calibration.p1, pivot, delta),
          p2: rotatePoint(img.calibration.p2, pivot, delta),
        }
      : null,
  }
}
