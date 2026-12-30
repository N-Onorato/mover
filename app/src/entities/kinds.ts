import type { FurnitureInstance, InteriorWall, Point, Project, ReferenceImage, Room } from '../types/project'
import { activeFurnitureInstances } from '../project/layouts'
import {
  furnitureCorners,
  imageCorners,
  rotateFurniture,
  rotateImage,
  rotateInteriorWall,
  rotatePoints,
  translatePoints,
} from './geometry'

// One definition per kind of canvas entity, so selection, marquee, multi-move,
// multi-rotate and drag previews loop over kinds instead of branching by hand.
// Gestures that only one kind has (vertex drag, furniture resize, ...) stay in
// SelectTool.

export interface EntityTypes {
  room: Room
  interiorWall: InteriorWall
  furniture: FurnitureInstance
  referenceImage: ReferenceImage
}
export type EntityKind = keyof EntityTypes
export type AnyEntity = { [K in EntityKind]: { kind: K; entity: EntityTypes[K] } }[EntityKind]

/** The Layers panel entry whose lock makes a kind click-through. */
export type LayerKey = 'rooms' | 'furniture' | 'referenceImages'

/** The project-store writes a kind needs; a structural subset of ProjectStore. */
export interface EntityWriter {
  updateRoom(id: string, patch: Partial<Room>): void
  updateInteriorWall(id: string, patch: Partial<InteriorWall>): void
  updateFurniture(id: string, patch: Partial<FurnitureInstance>): void
  updateReferenceImage(id: string, patch: Partial<ReferenceImage>): void
}

/** The project-store adds paste needs. */
export interface EntityAdder {
  addRoom(room: Room): void
  addInteriorWall(wall: InteriorWall): void
  addFurniture(instance: FurnitureInstance): void
  addReferenceImage(image: ReferenceImage): void
}

export interface KindDef<E> {
  /** On-canvas entities; furniture comes from the active layout. */
  list(project: Project): E[]
  layer: LayerKey
  /** Visible and unlocked. Interior walls follow their parent room. */
  live(e: E, project: Project): boolean
  /** Footprint points, for marquee containment and selection bounds. */
  outline(e: E): Point[]
  translate(e: E, dx: number, dy: number): E
  rotate(e: E, pivot: Point, delta: number): E
  /** Writes back what translate/rotate change. */
  save(store: EntityWriter, e: E): void
  /** Inserts a new entity; furniture goes into the active layout. */
  add(store: EntityAdder, e: E): void
}

const visibleUnlocked = (e: { visible: boolean; locked: boolean }) => e.visible && !e.locked

export const KINDS: { [K in EntityKind]: KindDef<EntityTypes[K]> } = {
  room: {
    list: (p) => p.rooms,
    layer: 'rooms',
    live: visibleUnlocked,
    outline: (r) => r.points,
    translate: (r, dx, dy) => ({ ...r, points: translatePoints(r.points, dx, dy) }),
    rotate: (r, pivot, delta) => ({ ...r, points: rotatePoints(r.points, pivot, delta) }),
    save: (s, r) => s.updateRoom(r.id, { points: r.points }),
    add: (s, r) => s.addRoom(r),
  },
  interiorWall: {
    list: (p) => p.interiorWalls,
    layer: 'rooms',
    live: (w, p) => {
      const room = p.rooms.find((r) => r.id === w.roomId)
      return !!room && visibleUnlocked(room)
    },
    outline: (w) => [w.a, w.b],
    translate: (w, dx, dy) => {
      const [a, b] = translatePoints([w.a, w.b], dx, dy)
      return { ...w, a, b }
    },
    rotate: (w, pivot, delta) => ({ ...w, ...rotateInteriorWall(w, pivot, delta) }),
    save: (s, w) => s.updateInteriorWall(w.id, { a: w.a, b: w.b }),
    add: (s, w) => s.addInteriorWall(w),
  },
  furniture: {
    list: activeFurnitureInstances,
    layer: 'furniture',
    live: visibleUnlocked,
    outline: furnitureCorners,
    translate: (f, dx, dy) => ({ ...f, x: f.x + dx, y: f.y + dy }),
    rotate: (f, pivot, delta) => ({ ...f, ...rotateFurniture(f, pivot, delta) }),
    save: (s, f) => s.updateFurniture(f.id, { x: f.x, y: f.y, rotation: f.rotation }),
    add: (s, f) => s.addFurniture(f),
  },
  referenceImage: {
    list: (p) => p.referenceImages,
    layer: 'referenceImages',
    live: visibleUnlocked,
    outline: imageCorners,
    translate: (img, dx, dy) => {
      const c = img.calibration
      const [p1, p2] = c ? translatePoints([c.p1, c.p2], dx, dy) : []
      return { ...img, x: img.x + dx, y: img.y + dy, calibration: c ? { ...c, p1, p2 } : null }
    },
    rotate: (img, pivot, delta) => ({ ...img, ...rotateImage(img, pivot, delta) }),
    save: (s, img) =>
      s.updateReferenceImage(img.id, { x: img.x, y: img.y, rotation: img.rotation, calibration: img.calibration }),
    add: (s, img) => s.addReferenceImage(img),
  },
}

/** Paint order, bottom to top. */
export const ENTITY_KINDS: readonly EntityKind[] = ['referenceImage', 'room', 'interiorWall', 'furniture']

/** KINDS[kind] with the entity type widened, for code that loops over kinds. */
export function kindDef(kind: EntityKind): KindDef<EntityTypes[EntityKind]> {
  return KINDS[kind] as KindDef<EntityTypes[EntityKind]>
}

/** Every on-canvas entity, in paint order. */
export function allEntities(project: Project): AnyEntity[] {
  return ENTITY_KINDS.flatMap((kind) => kindDef(kind).list(project).map((entity) => ({ kind, entity }) as AnyEntity))
}

export function findEntity(project: Project, id: string): AnyEntity | null {
  for (const kind of ENTITY_KINDS) {
    const entity = kindDef(kind).list(project).find((e) => e.id === id)
    if (entity) return { kind, entity } as AnyEntity
  }
  return null
}

/** Applies `fn` to each listed entity and saves the results. */
export function transformEntities(
  project: Project,
  ids: readonly string[],
  store: EntityWriter,
  fn: (def: KindDef<EntityTypes[EntityKind]>, e: EntityTypes[EntityKind]) => EntityTypes[EntityKind],
) {
  const wanted = new Set(ids)
  for (const { kind, entity } of allEntities(project)) {
    if (!wanted.has(entity.id)) continue
    const def = kindDef(kind)
    def.save(store, fn(def, entity))
  }
}
