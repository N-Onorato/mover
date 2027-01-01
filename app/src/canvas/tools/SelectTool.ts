import { commit } from '../../store/commit'
import { roundLength } from '../../utils/units'
import type { FurnitureInstance, Point, Project } from '../../types/project'
import { getInteractionMode, useUIStore } from '../../store/uiStore'
import { useProjectStore } from '../../store/projectStore'
import {
  angle,
  distance,
  distanceToSegment,
  pointInPolygon,
  pointInRotatedRect,
  pointsEqual,
  rotatePoint,
} from '../../utils/geometry'
import { isDoubleClick } from '../../utils/doubleClick'
import { isCoarsePointer } from '../../utils/pointer'
import { wallThresholdWorld } from '../../utils/wallThreshold'
import { MIN_FURNITURE_SIZE } from '../../furniture/catalog'
import type { PointerModifiers, ToolHandlers } from './types'
import { activeFurnitureInstances, activeFurnitureLayout } from '../../project/layouts'
import { clickTarget, drillTarget, widenToGroups } from '../../project/groups'
import {
  pointInRect,
  rectCenter,
  rotationDeltaFromPointer,
  selectionBounds,
  selectionBoxRect,
  selectionRotateHandle,
  type Rect,
} from './multiRotate'
import { furnitureCenter, furnitureCorners, pointInFurniture } from '../../entities/geometry'
import { ENTITY_KINDS, KINDS, allEntities, kindDef, transformEntities } from '../../entities/kinds'

// Hit-test thresholds are wider on touch devices - a fingertip can't land
// within a few pixels the way a mouse cursor can.
export const WALL_HIT_THRESHOLD_PX = isCoarsePointer ? 14 : 8
export const VERTEX_HIT_THRESHOLD_PX = isCoarsePointer ? 16 : 9
const MARQUEE_MIN_DRAG_PX = 4

export const FURNITURE_HANDLE_HIT_THRESHOLD_PX = isCoarsePointer ? 16 : 9
export const FURNITURE_ROTATE_HANDLE_HIT_THRESHOLD_PX = isCoarsePointer ? 18 : 10
export const FURNITURE_ROTATE_HANDLE_OFFSET_PX = 24
export const RADIUS_HANDLE_HIT_THRESHOLD_PX = isCoarsePointer ? 14 : 7

/** The rotate handle's world position: a fixed pixel offset above the
 * instance's top-mid edge, then rotated with the instance. */
export function furnitureRotateHandle(f: FurnitureInstance, ppu: number): Point {
  const center = furnitureCenter(f)
  const local: Point = { x: f.x + f.width / 2, y: f.y - FURNITURE_ROTATE_HANDLE_OFFSET_PX / ppu }
  return rotatePoint(local, center, f.rotation)
}

// Corner-radius handles ride the corner-to-centre diagonals: from a small
// fixed inset at 0 out to RADIUS_INSET_MAX of the way in at 1 (a full oval),
// leaving the middle free for moving the piece. Hidden on small pieces.
const RADIUS_INSET_MIN_PX = 10
const RADIUS_INSET_MAX = 0.6
const RADIUS_HANDLE_MIN_SIDE_PX = 56
const CORNER_SIGNS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const

function radiusInsetRange(f: FurnitureInstance, ppu: number): [number, number] {
  const lo = Math.min(RADIUS_INSET_MIN_PX / ppu / (Math.min(f.width, f.depth) / 2), RADIUS_INSET_MAX)
  return [lo, RADIUS_INSET_MAX]
}

/** World positions of the four radius handles, TL, TR, BR, BL; none on small pieces. */
export function furnitureRadiusHandles(f: FurnitureInstance, ppu: number): Point[] {
  if (Math.min(f.width, f.depth) * ppu < RADIUS_HANDLE_MIN_SIDE_PX) return []
  const [lo, hi] = radiusInsetRange(f, ppu)
  const s = lo + Math.min(1, Math.max(0, f.cornerRadius ?? 0)) * (hi - lo)
  const c = furnitureCenter(f)
  return CORNER_SIGNS.map(([sx, sy]) =>
    rotatePoint({ x: c.x + sx * (f.width / 2) * (1 - s), y: c.y + sy * (f.depth / 2) * (1 - s) }, c, f.rotation),
  )
}

/** The cornerRadius that puts `corner`'s handle nearest `pt`. */
export function radiusFromPointer(f: FurnitureInstance, corner: number, pt: Point, ppu: number): number {
  const [lo, hi] = radiusInsetRange(f, ppu)
  const c = furnitureCenter(f)
  const l = rotatePoint(pt, c, -f.rotation)
  const [sx, sy] = CORNER_SIGNS[corner]
  const s = (2 - (sx * (l.x - c.x)) / (f.width / 2) - (sy * (l.y - c.y)) / (f.depth / 2)) / 2
  const t = Math.min(1, Math.max(0, (s - lo) / (hi - lo)))
  return Math.round(t * 100) / 100
}

/** Track whether the pointer is over the single selected piece. */
function updateHover(pt: Point) {
  const ui = useUIStore.getState()
  const f = ui.selectedIds.length === 1
    ? activeFurnitureInstances(useProjectStore.getState().project).find((ff) => ff.id === ui.selectedIds[0])
    : undefined
  const id = f && pointInRotatedRect(pt, { x: f.x, y: f.y, width: f.width, height: f.depth }, f.rotation) ? f.id : null
  if (id !== ui.hoveredFurnitureId) ui.setHoveredFurnitureId(id)
}

// E3b: double-click-on-wall vertex insertion. Track the last edge that was
// clicked so a second click within the double-click window on the *same*
// edge inserts a vertex instead of starting another wall drag.
let lastClickMs = 0
let lastClickEdge: { roomId: string; edgeIndex: number } | null = null
/** Last furniture press, for double-click into a group. */
let lastFurnitureClick = { id: '', at: 0 }

/** What a move or rotate of the selection touches: every live selected
 * entity, plus interior walls anchored to a selected room. */
function dragTargets(selectedIds: string[], project: Project): string[] {
  const selected = new Set(selectedIds)
  const ids = allEntities(project)
    .filter(({ kind, entity }) => selected.has(entity.id) && kindDef(kind).live(entity, project))
    .map(({ entity }) => entity.id)
  const idSet = new Set(ids)
  for (const w of project.interiorWalls) {
    if (!idSet.has(w.id) && idSet.has(w.roomId) && KINDS.interiorWall.live(w, project)) ids.push(w.id)
  }
  return ids
}

/** O7 (#47): the multi-selection box, shared with HighlightLayer. Only exists
 * for 2+ live selected entities (anchored walls ride along but don't count).
 * `rect` is `bounds` padded for drawing/hit-testing at `ppu`. */
export function computeSelectionBox(
  selectedIds: string[],
  project: Project,
  ppu: number,
): { ids: string[]; bounds: Rect; rect: Rect } | null {
  if (selectedIds.length < 2) return null
  const ids = dragTargets(selectedIds, project)
  const selected = new Set(selectedIds)
  if (ids.filter((id) => selected.has(id)).length < 2) return null
  const idSet = new Set(ids)
  const bounds = selectionBounds(
    allEntities(project)
      .filter(({ entity }) => idSet.has(entity.id))
      .flatMap(({ kind, entity }) => kindDef(kind).outline(entity)),
  )
  if (!bounds) return null
  return { ids, bounds, rect: selectionBoxRect(bounds, ppu) }
}

/** Shared onPointerDown tail for all three body hit tests (furniture/wall/
 * room), for both single-item and multi-selected drags: snapshot the given
 * ids into a MultiDragState and enter 'multi' interaction mode. */
function startMultiDrag(selectedIds: string[], worldPt: Point) {
  const { setDragState, setDragAnchorWorld } = useUIStore.getState()
  setDragState({ kind: 'multi', ids: dragTargets(selectedIds, useProjectStore.getState().project), dx: 0, dy: 0 })
  setDragAnchorWorld(worldPt)
  lastClickEdge = null
}

export const SelectTool: ToolHandlers = {
  /** M2 (#33) - the click-priority rule, stated once so the ordering below is
   * a decision rather than an accident of how the steps were appended:
   *
   *   **The topmost unlocked, visible layer under the cursor wins a click.**
   *
   * LayoutCanvas paints reference images -> rooms -> interior walls ->
   * furniture, so the hit tests below run in the *reverse* of paint order:
   * furniture, then room vertex/edge, then interior wall, then room body,
   * then reference image, then (nothing hit) marquee. Every step returns on
   * first match.
   *
   * The consequence worth knowing: a reference image is usually imported
   * specifically to trace a room over, so the finished room covers it. While
   * the rooms layer is unlocked, clicks in that overlap select the room - the
   * image is not click-reachable there. That is intended, and it is stable:
   * it depends only on which layers are unlocked, never on where inside the
   * shape you happen to click. Two deterministic ways to reach a covered
   * image:
   *   1. lock the Rooms layer in the Layers panel, or
   *   2. marquee-select it - onPointerUp unions matches across every entity
   *      type instead of taking the first hit, so z-order doesn't apply.
   *
   * Reference images also ship with their layer locked by default
   * (uiStore's lockedLayers.referenceImages), which is deliberate: a tracing
   * photo shouldn't be grabbable while you draw over it. */
  onPointerDown(worldPt: Point, rawWorldPt: Point, ppu: number, modifiers: PointerModifiers) {
    const { setDragAnchorWorld } = useUIStore.getState()
    setDragAnchorWorld(null)
    // O1 (#41): a pointer-down always begins a fresh gesture. If the previous
    // one never got its pointer-up, its preview (dragState / marquee) would
    // otherwise outlive it - layers keep drawing the entity at the stale
    // dragged position while hit-testing still uses the committed one, so the
    // entity looks stuck and then snaps back. Every branch below that starts
    // a drag or marquee sets its own state again.
    useUIStore.getState().setDragState(null)
    useUIStore.getState().setMarquee(null)

    const { project } = useProjectStore.getState()
    const { rooms, interiorWalls, referenceImages } = project
    const furnitureInstances = activeFurnitureInstances(project)
    const {
      lockedLayers,
      selectedIds,
      setSelection,
      setSelectedWall,
      setDragState,
      setMarquee,
    } = useUIStore.getState()

    // Double-clicking a grouped piece selects one level deeper in its group.
    const layout = activeFurnitureLayout(project)
    const hit = lockedLayers.furniture
      ? undefined
      : furnitureInstances.findLast(
          (f) =>
            f.visible &&
            !f.locked &&
            pointInFurniture(rawWorldPt, f),
        )
    const now = Date.now()
    const isDouble = !!hit && hit.id === lastFurnitureClick.id && isDoubleClick(lastFurnitureClick.at, now)
    lastFurnitureClick = { id: hit?.id ?? '', at: now }
    if (hit?.groupId && isDouble && layout) {
      const ids = drillTarget(layout, hit.id, selectedIds)
      setSelection(ids)
      startMultiDrag(ids, worldPt)
      return
    }

    // 0. O7 (#47): multi-selection bounding box. Only exists for 2+ selected
    // selectable entities, so it never overlaps the single-furniture handles
    // below. Its rotate handle is tested first for the same reason those are:
    // it must stay grabbable where it overlaps other geometry. Then the box
    // interior: a press anywhere inside it moves the whole selection, not only
    // a press on a member - except on an *unselected* furniture piece, which
    // is painted on top of everything and so still wins the click (selecting
    // it), exactly as it would with no box.
    const box = computeSelectionBox(selectedIds, project, ppu)
    if (box) {
      const handle = selectionRotateHandle(box.rect, ppu)
      if (distance(rawWorldPt, handle) <= FURNITURE_ROTATE_HANDLE_HIT_THRESHOLD_PX / ppu) {
        setDragState({ kind: 'multiRotate', ids: box.ids, pivot: rectCenter(box.rect), delta: 0 })
        lastClickEdge = null
        return
      }
      if (pointInRect(rawWorldPt, box.rect)) {
        const selectedSet = new Set(selectedIds)
        const hitsUnselectedFurniture =
          !lockedLayers.furniture &&
          furnitureInstances.some(
            (f) =>
              f.visible &&
              !f.locked &&
              !selectedSet.has(f.id) &&
              pointInFurniture(rawWorldPt, f),
          )
        if (!hitsUnselectedFurniture) {
          setSelectedWall(null)
          startMultiDrag(selectedIds, worldPt)
          return
        }
      }
    }

    // 1. Furniture handle hit test - only relevant while exactly one
    // furniture instance is selected. Runs before every other hit test so
    // handles stay grabbable even where they overlap a room edge/vertex.
    if (!lockedLayers.furniture && selectedIds.length === 1) {
      const selectedFurniture = furnitureInstances.find((f) => f.id === selectedIds[0])
      if (selectedFurniture && selectedFurniture.visible && !selectedFurniture.locked) {
        const rotateHandle = furnitureRotateHandle(selectedFurniture, ppu)
        if (distance(rawWorldPt, rotateHandle) <= FURNITURE_ROTATE_HANDLE_HIT_THRESHOLD_PX / ppu) {
          setDragState({
            kind: 'furnitureRotate',
            id: selectedFurniture.id,
            center: furnitureCenter(selectedFurniture),
            originalRotation: selectedFurniture.rotation,
            currentRotation: selectedFurniture.rotation,
          })
          lastClickEdge = null
          return
        }

        const radiusHandles = furnitureRadiusHandles(selectedFurniture, ppu)
        for (let ci = 0; ci < radiusHandles.length; ci++) {
          if (distance(rawWorldPt, radiusHandles[ci]) <= RADIUS_HANDLE_HIT_THRESHOLD_PX / ppu) {
            setDragState({
              kind: 'furnitureRadius',
              id: selectedFurniture.id,
              corner: ci,
              current: selectedFurniture.cornerRadius ?? 0,
            })
            lastClickEdge = null
            return
          }
        }

        const corners = furnitureCorners(selectedFurniture)
        for (let ci = 0; ci < corners.length; ci++) {
          if (distance(rawWorldPt, corners[ci]) <= FURNITURE_HANDLE_HIT_THRESHOLD_PX / ppu) {
            setDragState({
              kind: 'furnitureResize',
              id: selectedFurniture.id,
              corner: ci as 0 | 1 | 2 | 3,
              rotation: selectedFurniture.rotation,
              originalX: selectedFurniture.x,
              originalY: selectedFurniture.y,
              originalWidth: selectedFurniture.width,
              originalDepth: selectedFurniture.depth,
              currentX: selectedFurniture.x,
              currentY: selectedFurniture.y,
              currentWidth: selectedFurniture.width,
              currentDepth: selectedFurniture.depth,
            })
            lastClickEdge = null
            return
          }
        }
      }
    }

    // 2. Furniture body hit test - select and begin a move drag. Gated
    // independently by lockedLayers.furniture (not lockedLayers.rooms), and
    // runs before every room/wall test because furniture paints on top of
    // them (see the priority rule above).
    if (!lockedLayers.furniture) {
      for (let fi = furnitureInstances.length - 1; fi >= 0; fi--) {
        const f = furnitureInstances[fi]
        if (!f.visible || f.locked) continue
        if (pointInFurniture(rawWorldPt, f)) {
          // A click picks the piece's group (project/groups.ts); a selected piece drags the selection.
          const isSelected = selectedIds.includes(f.id)
          const ids = isSelected ? selectedIds : layout ? clickTarget(layout, f.id, selectedIds) : [f.id]
          if (!isSelected) setSelection(ids)
          startMultiDrag(ids, worldPt)
          return
        }
      }
    }

    // Read once and reused below (step 8's reference-image test sits between
    // this room block and the marquee fallback, but is independently gated
    // by lockedLayers.referenceImages so it needed to leave this condition).
    const roomsUnlocked = !lockedLayers.rooms

    if (roomsUnlocked) {
      // 3. Vertex hit test takes priority over edge hit test (vertices sit on
      // edges' endpoints).
      for (let ri = rooms.length - 1; ri >= 0; ri--) {
        const room = rooms[ri]
        if (!room.visible || room.locked) continue
        const pts = room.points
        const vertexThresholdWorld = wallThresholdWorld(VERTEX_HIT_THRESHOLD_PX, room.wallThickness, ppu)
        for (let vi = 0; vi < pts.length; vi++) {
          if (distance(rawWorldPt, pts[vi]) <= vertexThresholdWorld) {
            setSelection([room.id])
            setSelectedWall(null)
            setDragState({
              kind: 'vertex',
              roomId: room.id,
              vertexIndex: vi,
              originalPoints: pts,
              currentPoints: pts,
            })
            lastClickEdge = null
            return
          }
        }
      }

      // 4. Edge (wall) hit test - single-select / wall-select behavior,
      // starts a wall drag, or (E3b) inserts a vertex on double-click.
      for (let ri = rooms.length - 1; ri >= 0; ri--) {
        const room = rooms[ri]
        if (!room.visible || room.locked) continue
        const pts = room.points
        const thresholdWorld = wallThresholdWorld(WALL_HIT_THRESHOLD_PX, room.wallThickness, ppu)
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i]
          const b = pts[(i + 1) % pts.length]
          if (distanceToSegment(rawWorldPt, a, b) <= thresholdWorld) {
            const now = Date.now()
            const doubleClicked =
              isDoubleClick(lastClickMs, now) &&
              lastClickEdge !== null &&
              lastClickEdge.roomId === room.id &&
              lastClickEdge.edgeIndex === i

            if (doubleClicked) {
              lastClickMs = 0
              lastClickEdge = null
              const nextPoints = pts.slice()
              nextPoints.splice(i + 1, 0, worldPt)
              commit((s) => s.updateRoom(room.id, { points: nextPoints }))
              setSelection([room.id])
              setSelectedWall(null)
              return
            }

            lastClickMs = now
            lastClickEdge = { roomId: room.id, edgeIndex: i }

            setSelection([room.id])
            setSelectedWall({ roomId: room.id, edgeIndex: i })
            setDragState({
              kind: 'wall',
              roomId: room.id,
              edgeIndex: i,
              originalPoints: pts,
              currentPoints: pts,
            })
            setDragAnchorWorld(worldPt)
            return
          }
        }
      }

      // 5. Interior wall endpoint hit test (E3) - begin an endpoint drag.
      // Runs after perimeter vertex/edge tests so the outer shell takes
      // priority over interior walls.
      for (let wi = interiorWalls.length - 1; wi >= 0; wi--) {
        const wall = interiorWalls[wi]
        const parentRoom = rooms.find((r) => r.id === wall.roomId)
        if (!parentRoom || !parentRoom.visible || parentRoom.locked) continue
        const vertexThresholdWorld = wallThresholdWorld(VERTEX_HIT_THRESHOLD_PX, wall.thickness, ppu)
        const which: 'a' | 'b' | null =
          distance(rawWorldPt, wall.a) <= vertexThresholdWorld
            ? 'a'
            : distance(rawWorldPt, wall.b) <= vertexThresholdWorld
              ? 'b'
              : null
        if (which) {
          setSelection([wall.id])
          setDragState({
            kind: 'interiorWallEndpoint',
            wallId: wall.id,
            which,
            originalA: wall.a,
            originalB: wall.b,
            currentA: wall.a,
            currentB: wall.b,
          })
          lastClickEdge = null
          return
        }
      }

      // 6. Interior wall body hit test (E3) - select and begin a whole-wall
      // drag.
      for (let wi = interiorWalls.length - 1; wi >= 0; wi--) {
        const wall = interiorWalls[wi]
        const parentRoom = rooms.find((r) => r.id === wall.roomId)
        if (!parentRoom || !parentRoom.visible || parentRoom.locked) continue
        const thresholdWorld = wallThresholdWorld(WALL_HIT_THRESHOLD_PX, wall.thickness, ppu)
        if (distanceToSegment(rawWorldPt, wall.a, wall.b) <= thresholdWorld) {
          const isMultiSelected = selectedIds.length > 1 && selectedIds.includes(wall.id)
          if (!isMultiSelected) setSelection([wall.id])
          startMultiDrag(isMultiSelected ? selectedIds : [wall.id], worldPt)
          return
        }
      }

      // 7. Room body hit test - select and (E5) begin a room drag. If the
      // clicked room is part of an existing multi-selection, drag every
      // selected room together, preserving relative positions.
      for (let ri = rooms.length - 1; ri >= 0; ri--) {
        const room = rooms[ri]
        if (!room.visible || room.locked) continue
        if (pointInPolygon(rawWorldPt, room.points)) {
          const isMultiSelected = selectedIds.length > 1 && selectedIds.includes(room.id)
          setSelectedWall(null)

          if (!isMultiSelected) setSelection([room.id])
          startMultiDrag(isMultiSelected ? selectedIds : [room.id], worldPt)
          return
        }
      }
    }

    // 8. Reference image hit test (I3) - last before the marquee fallback,
    // because images are the bottom-most painted layer (see the priority rule
    // on this handler). Gated independently by lockedLayers.referenceImages
    // (not lockedLayers.rooms), same as the furniture body test above, so
    // locking Rooms is what lets a click reach an image underneath one.
    if (!lockedLayers.referenceImages) {
      for (let ii = referenceImages.length - 1; ii >= 0; ii--) {
        const img = referenceImages[ii]
        if (!img.visible || img.locked) continue
        if (pointInRotatedRect(rawWorldPt, img, img.rotation)) {
          const isMultiSelected = selectedIds.length > 1 && selectedIds.includes(img.id)
          if (!isMultiSelected) setSelection([img.id])
          startMultiDrag(isMultiSelected ? selectedIds : [img.id], worldPt)
          return
        }
      }
    }

    // 9. Nothing hit: begin a marquee drag. Whether this ends up being a
    // plain click (deselect) or an actual drag (box-select) is resolved on
    // pointer-up, once we know the total drag distance. This always starts,
    // regardless of any layer's lock state - locked layers only affect which
    // entities the marquee can pick up on release (step 3 below), not
    // whether a marquee can be drawn at all.
    lastClickEdge = null
    // Shift-drag adds to the selection - SHORTCUTS['canvas.marqueeAdd'].
    setMarquee({ start: worldPt, end: worldPt, additive: modifiers.shift })
  },

  onPointerMove(worldPt: Point, ppu: number, modifiers: PointerModifiers) {
    const ui = useUIStore.getState()
    const { dragState, setDragState, marquee, setMarquee, dragAnchorWorld } = ui
    const mode = getInteractionMode(ui)
    updateHover(worldPt)

    if (mode === 'marquee' && marquee) {
      setMarquee({ ...marquee, end: worldPt })
      return
    }

    if (mode === 'wall' && dragState?.kind === 'wall' && dragAnchorWorld) {
      const dx = worldPt.x - dragAnchorWorld.x
      const dy = worldPt.y - dragAnchorWorld.y
      const { originalPoints, edgeIndex } = dragState
      const next = originalPoints.slice()
      const i = edgeIndex
      const j = (edgeIndex + 1) % originalPoints.length
      next[i] = { x: originalPoints[i].x + dx, y: originalPoints[i].y + dy }
      next[j] = { x: originalPoints[j].x + dx, y: originalPoints[j].y + dy }
      setDragState({ ...dragState, currentPoints: next })
      return
    }

    if (mode === 'vertex' && dragState?.kind === 'vertex') {
      const next = dragState.originalPoints.slice()
      next[dragState.vertexIndex] = worldPt
      setDragState({ ...dragState, currentPoints: next })
      return
    }

    if (mode === 'multi' && dragState?.kind === 'multi' && dragAnchorWorld) {
      // F2: just the translation offset - no per-frame array/object allocation
      // for every dragged room/furniture/wall. Preview layers derive live
      // positions from this offset plus the (unmutated) project state.
      setDragState({ ...dragState, dx: worldPt.x - dragAnchorWorld.x, dy: worldPt.y - dragAnchorWorld.y })
      return
    }

    // E3: interior wall endpoint drag is a free move (no re-snap while
    // dragging - snapping only happens at initial placement).
    if (mode === 'interiorWallEndpoint' && dragState?.kind === 'interiorWallEndpoint') {
      if (dragState.which === 'a') {
        setDragState({ ...dragState, currentA: worldPt })
      } else {
        setDragState({ ...dragState, currentB: worldPt })
      }
      return
    }

    if (mode === 'furnitureResize' && dragState?.kind === 'furnitureResize') {
      // Resize along the box's own rotated axes, keeping the corner opposite
      // the dragged one fixed in world space. Working in a fixed unrotated
      // local frame (as a plain "unrotate the pointer, do axis-aligned math"
      // approach would) breaks here: x/y/width/depth define the box's
      // *unrotated* extent, but rendering always rotates around the
      // *current* center (recomputed as x+w/2, y+h/2 every frame) - and that
      // center shifts as width/depth change mid-drag. So instead the anchor
      // corner's fixed world position is computed once up front, and the
      // drag is resolved by projecting the pointer onto the box's rotated
      // u/v axes relative to that fixed anchor.
      const rad = dragState.rotation * (Math.PI / 180)
      const u = { x: Math.cos(rad), y: Math.sin(rad) } // box's local +x axis in world space
      const v = { x: -Math.sin(rad), y: Math.cos(rad) } // box's local +y axis in world space

      const origCenter = {
        x: dragState.originalX + dragState.originalWidth / 2,
        y: dragState.originalY + dragState.originalDepth / 2,
      }
      // rectPoints/corner order is TL,TR,BR,BL -> signs along (u,v) from center.
      const CORNER_SIGNS: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]
      const [dsx, dsy] = CORNER_SIGNS[dragState.corner]
      const asx = -dsx
      const asy = -dsy
      const halfW0 = dragState.originalWidth / 2
      const halfH0 = dragState.originalDepth / 2

      const anchorWorld = {
        x: origCenter.x + asx * halfW0 * u.x + asy * halfH0 * v.x,
        y: origCenter.y + asx * halfW0 * u.y + asy * halfH0 * v.y,
      }

      const diff = { x: worldPt.x - anchorWorld.x, y: worldPt.y - anchorWorld.y }
      const alongU = diff.x * u.x + diff.y * u.y
      const alongV = diff.x * v.x + diff.y * v.y

      const newWidth = Math.max(MIN_FURNITURE_SIZE, Math.abs(alongU))
      const newDepth = Math.max(MIN_FURNITURE_SIZE, Math.abs(alongV))

      const newCenter = {
        x: anchorWorld.x - asx * (newWidth / 2) * u.x - asy * (newDepth / 2) * v.x,
        y: anchorWorld.y - asx * (newWidth / 2) * u.y - asy * (newDepth / 2) * v.y,
      }

      setDragState({
        ...dragState,
        currentX: newCenter.x - newWidth / 2,
        currentY: newCenter.y - newDepth / 2,
        currentWidth: newWidth,
        currentDepth: newDepth,
      })
      return
    }

    if (mode === 'multiRotate' && dragState?.kind === 'multiRotate') {
      const { settings } = useProjectStore.getState().project
      // Ctrl flips snapping - SHORTCUTS['canvas.snapInvert'].
      const effectiveSnap = modifiers.ctrl ? !settings.snapToGrid : settings.snapToGrid
      setDragState({ ...dragState, delta: rotationDeltaFromPointer(dragState.pivot, worldPt, effectiveSnap) })
      return
    }

    if (mode === 'furnitureRadius' && dragState?.kind === 'furnitureRadius') {
      const f = activeFurnitureInstances(useProjectStore.getState().project).find((ff) => ff.id === dragState.id)
      if (f) setDragState({ ...dragState, current: radiusFromPointer(f, dragState.corner, worldPt, ppu) })
      return
    }

    if (mode === 'furnitureRotate' && dragState?.kind === 'furnitureRotate') {
      const rawAngle = angle(dragState.center, worldPt) + 90
      let currentRotation = ((rawAngle % 360) + 360) % 360
      const { settings } = useProjectStore.getState().project
      // Ctrl flips snapping - SHORTCUTS['canvas.snapInvert'].
      const effectiveSnap = modifiers.ctrl ? !settings.snapToGrid : settings.snapToGrid
      if (effectiveSnap) {
        currentRotation = (Math.round(currentRotation / 45) * 45) % 360
      }
      setDragState({ ...dragState, currentRotation })
      return
    }
  },

  onPointerUp(worldPt: Point, ppu: number) {
    queueMicrotask(() => updateHover(worldPt)) // after any selection change below
    const {
      dragState,
      setDragState,
      marquee,
      setMarquee,
      selectedIds,
      setSelection,
      clearSelection,
      setDragAnchorWorld,
    } = useUIStore.getState()
    const endPt = worldPt
    const mode = getInteractionMode(useUIStore.getState())

    if (mode === 'marquee' && marquee && endPt) {
      const movedWorld = distance(marquee.start, marquee.end)
      const { project } = useProjectStore.getState()
      const minX = Math.min(marquee.start.x, marquee.end.x)
      const maxX = Math.max(marquee.start.x, marquee.end.x)
      const minY = Math.min(marquee.start.y, marquee.end.y)
      const maxY = Math.max(marquee.start.y, marquee.end.y)
      const inBox = (p: Point) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY

      const wasDrag = movedWorld * ppu >= MARQUEE_MIN_DRAG_PX

      if (!wasDrag) {
        // Plain click on empty space: preserve existing deselect behavior.
        if (!marquee.additive) clearSelection()
      } else {
        const { lockedLayers } = useUIStore.getState()

        const hits = ENTITY_KINDS.filter((kind) => !lockedLayers[kindDef(kind).layer]).flatMap((kind) => {
          const def = kindDef(kind)
          return def
            .list(project)
            .filter((e) => def.live(e, project) && def.outline(e).every(inBox))
            .map((e) => e.id)
        })
        const layout = activeFurnitureLayout(project)
        const hitIds = layout ? widenToGroups(layout, hits) : hits

        if (marquee.additive) {
          const merged = Array.from(new Set([...selectedIds, ...hitIds]))
          setSelection(merged)
        } else {
          setSelection(hitIds)
        }
      }

      setMarquee(null)
      return
    }

    if ((mode === 'wall' || mode === 'vertex') && dragState && (dragState.kind === 'wall' || dragState.kind === 'vertex')) {
      const { project } = useProjectStore.getState()
      const room = project.rooms.find((r) => r.id === dragState.roomId)
      const moved = room ? !pointsEqual(room.points, dragState.currentPoints) : false
      if (room && moved) {
        commit((s) => s.updateRoom(room.id, { points: dragState.currentPoints }))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'multi' && dragState?.kind === 'multi') {
      // The project is still the pre-drag original, so commit it moved once.
      const { dx, dy } = dragState
      if (dx !== 0 || dy !== 0) {
        const { project } = useProjectStore.getState()
        commit((s) => transformEntities(project, dragState.ids, s, (def, e) => def.translate(e, dx, dy)))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'multiRotate' && dragState?.kind === 'multiRotate') {
      const { delta, pivot } = dragState
      if (delta !== 0) {
        const { project } = useProjectStore.getState()
        commit((s) => transformEntities(project, dragState.ids, s, (def, e) => def.rotate(e, pivot, delta)))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'interiorWallEndpoint' && dragState?.kind === 'interiorWallEndpoint') {
      const { project } = useProjectStore.getState()
      const wall =project.interiorWalls.find((w) => w.id === dragState.wallId)
      const moved = wall
        ? !pointsEqual([wall.a, wall.b], [dragState.currentA, dragState.currentB])
        : false
      if (wall && moved) {
        commit((s) => s.updateInteriorWall(wall.id, { a: dragState.currentA, b: dragState.currentB }))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'furnitureResize' && dragState?.kind === 'furnitureResize') {
      const { project } = useProjectStore.getState()
      const f = activeFurnitureInstances(project).find((ff) => ff.id === dragState.id)
      const moved = f
        ? f.x !== dragState.currentX ||
          f.y !== dragState.currentY ||
          f.width !== dragState.currentWidth ||
          f.depth !== dragState.currentDepth
        : false
      if (f && moved) {
        commit((s) =>
          s.updateFurniture(f.id, {
            x: roundLength(dragState.currentX),
            y: roundLength(dragState.currentY),
            width: roundLength(dragState.currentWidth),
            depth: roundLength(dragState.currentDepth),
          }),
        )
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'furnitureRadius' && dragState?.kind === 'furnitureRadius') {
      const f = activeFurnitureInstances(useProjectStore.getState().project).find((ff) => ff.id === dragState.id)
      if (f && (f.cornerRadius ?? 0) !== dragState.current) {
        commit((s) => s.updateFurniture(f.id, { cornerRadius: dragState.current }))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    if (mode === 'furnitureRotate' && dragState?.kind === 'furnitureRotate') {
      const { project } = useProjectStore.getState()
      const f = activeFurnitureInstances(project).find((ff) => ff.id === dragState.id)
      const moved = f ? f.rotation !== dragState.currentRotation : false
      if (f && moved) {
        commit((s) => s.updateFurniture(f.id, { rotation: dragState.currentRotation }))
      }
      setDragState(null)
      setDragAnchorWorld(null)
      return
    }

    setDragState(null)
    setMarquee(null)
    setDragAnchorWorld(null)
  },

  onKeyDown(_e) {},
  onRightClick() {},

  // A pinch started mid-drag: drop the in-progress drag/marquee without
  // committing. Safe because every drag variant previews via dragState and
  // only writes to projectStore on pointer-up.
  onGestureCancel() {
    const { setDragState, setMarquee, setDragAnchorWorld } =
      useUIStore.getState()
    setDragState(null)
    setMarquee(null)
    setDragAnchorWorld(null)
    lastClickEdge = null
  },

  // Furniture handles (resize corners, rotate handle) sit at precise,
  // non-grid-aligned world positions - a fixed pixel offset for the rotate
  // handle, arbitrary rotated corners for resize. If the incoming pointer
  // were grid-snapped, clicks would almost never land within the handles'
  // hit radius whenever snap-to-grid is on. So once a furniture instance is
  // selected, pointer coordinates are raw for the rest of that interaction -
  // hit-testing, and the ensuing resize/rotate/move drag. This also covers
  // furniture dragged as part of a multi-selection (#27's 'multi' drag
  // state): without it, every pointer-move during that drag gets re-snapped
  // to the grid, and furniture - previously always raw-pointer-smooth in the
  // single-select case - visibly jumps in grid increments instead of
  // tracking the cursor.
  //
  // O7 (#47): a multi-rotate drag also needs raw coordinates - the angle is
  // taken from the pointer's position around the pivot, and grid-snapping the
  // pointer would quantize that angle in a position-dependent way (even for a
  // selection with no furniture in it, e.g. two rooms).
  wantsRawPointer() {
    const { selectedIds, dragState } = useUIStore.getState()
    if (dragState?.kind === 'multiRotate') return true
    const furnitureInstances = activeFurnitureInstances(useProjectStore.getState().project)
    return furnitureInstances.some((f) => selectedIds.includes(f.id))
  },
}
