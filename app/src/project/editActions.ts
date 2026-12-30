import type { FurnitureGroup, Project } from '../types/project'
import { allEntities, kindDef, transformEntities, type AnyEntity } from '../entities/kinds'
import { commit } from '../store/commit'
import { useHistoryStore } from '../store/historyStore'
import { useProjectStore } from '../store/projectStore'
import { useUIStore } from '../store/uiStore'
import { activeFurnitureLayout } from './layouts'
import { cloneGroups, groupSelection, groupsCoveredBy, layoutGroups, ungroupSelection } from './groups'

// In-app clipboard for canvas entities. A copied room brings its interior
// walls and whole furniture groups; each paste lands one grid step further
// from the original.

interface Clip {
  items: AnyEntity[]
  /** Ids that were selected (walls riding along with a room aren't). */
  selected: Set<string>
  groups: FurnitureGroup[]
  pastes: number
}

let clip: Clip | null = null

/** Selected entities plus walls anchored to a selected room, in paint order. */
function gather(project: Project, ids: readonly string[]): AnyEntity[] {
  const wanted = new Set(ids)
  return allEntities(project).filter(
    (it) => wanted.has(it.entity.id) || (it.kind === 'interiorWall' && wanted.has(it.entity.roomId)),
  )
}

/** Furniture groups the copied pieces fill completely. */
function coveredGroups(project: Project, items: AnyEntity[]): FurnitureGroup[] {
  const layout = activeFurnitureLayout(project)
  return layout ? groupsCoveredBy(layout, items.filter((it) => it.kind === 'furniture').map((it) => it.entity.id)) : []
}

/** Adds offset copies with fresh ids, selects the copies of `selected`. */
function placeCopies(items: AnyEntity[], selected: Set<string>, groups: FurnitureGroup[], offset: number) {
  const { project } = useProjectStore.getState()
  const layout = activeFurnitureLayout(project)
  const cloned = cloneGroups(groups, layout ? layoutGroups(layout) : [])
  const newIds = new Map(items.map((it) => [it.entity.id, crypto.randomUUID()]))
  const roomIds = new Set(project.rooms.map((r) => r.id))
  const copies: AnyEntity[] = []
  for (const it of items) {
    const def = kindDef(it.kind)
    const entity = structuredClone(def.translate(it.entity, offset, offset))
    entity.id = newIds.get(it.entity.id)!
    if (it.kind === 'interiorWall') {
      const w = entity as typeof it.entity
      w.roomId = newIds.get(w.roomId) ?? w.roomId
      // A lone wall whose room was deleted since copying has nowhere to go.
      if (!newIds.has(it.entity.roomId) && !roomIds.has(w.roomId)) continue
    }
    if (it.kind === 'furniture') (entity as typeof it.entity).groupId = cloned.remap(it.entity.groupId)
    copies.push({ kind: it.kind, entity } as AnyEntity)
  }
  if (copies.length === 0) return
  commit((s) => {
    copies.forEach((c) => kindDef(c.kind).add(s, c.entity))
    if (cloned.groups.length) s.updateActiveLayout((l) => ({ ...l, groups: [...layoutGroups(l), ...cloned.groups] }))
  })
  useUIStore
    .getState()
    .setSelection(items.filter((it) => selected.has(it.entity.id)).map((it) => newIds.get(it.entity.id)!))
}

const gridStep = () => useProjectStore.getState().project.settings.gridSize

export function copySelection() {
  const { selectedIds } = useUIStore.getState()
  if (selectedIds.length === 0) return
  const { project } = useProjectStore.getState()
  const items = gather(project, selectedIds)
  clip = { items: structuredClone(items), selected: new Set(selectedIds), groups: coveredGroups(project, items), pastes: 0 }
}

export function cutSelection() {
  const { selectedIds, clearSelection } = useUIStore.getState()
  if (selectedIds.length === 0) return
  copySelection()
  commit((s) => s.removeEntities(selectedIds))
  clearSelection()
  // A cut piece pastes back where it was first.
  if (clip) clip.pastes = -1
}

export function pasteClipboard() {
  if (!clip) return
  clip.pastes++
  placeCopies(clip.items, clip.selected, clip.groups, clip.pastes * gridStep())
}

/** Copies the selection one grid step over without touching the clipboard. */
export function duplicateSelection() {
  const { selectedIds } = useUIStore.getState()
  if (selectedIds.length === 0) return
  const { project } = useProjectStore.getState()
  const items = gather(project, selectedIds)
  placeCopies(items, new Set(selectedIds), coveredGroups(project, items), gridStep())
}

let lastNudge: { key: string; at: number; snapshot?: Project } = { key: '', at: 0 }
const NUDGE_MERGE_MS = 1000

/** Moves the selection by (dx, dy); rapid repeats on the same selection are one undo step. */
export function nudgeSelection(dx: number, dy: number) {
  const { selectedIds } = useUIStore.getState()
  const { project } = useProjectStore.getState()
  const ids = gather(project, selectedIds)
    .filter((it) => kindDef(it.kind).live(it.entity, project))
    .map((it) => it.entity.id)
  if (ids.length === 0) return
  const move = (s: Parameters<typeof transformEntities>[2]) =>
    transformEntities(project, ids, s, (def, e) => def.translate(e, dx, dy))
  const key = ids.join()
  const now = Date.now()
  const top = () => useHistoryStore.getState().past.at(-1)
  const merge = key === lastNudge.key && now - lastNudge.at < NUDGE_MERGE_MS && top() === lastNudge.snapshot
  if (merge) move(useProjectStore.getState())
  else commit(move)
  lastNudge = { key, at: now, snapshot: top() }
}

/** Group / ungroup the selected furniture; false when there is nothing to do. */
export function canGroup(project: Project, selectedIds: readonly string[], ungroup = false): boolean {
  const layout = activeFurnitureLayout(project)
  return !!layout && (ungroup ? ungroupSelection : groupSelection)(layout, selectedIds) !== null
}

export function groupSelected() {
  regroup(groupSelection)
}

export function ungroupSelected() {
  regroup(ungroupSelection)
}

function regroup(op: typeof ungroupSelection) {
  const { selectedIds } = useUIStore.getState()
  const layout = activeFurnitureLayout(useProjectStore.getState().project)
  const next = layout && op(layout, selectedIds)
  if (next) commit((s) => s.updateActiveLayout(() => next))
}
