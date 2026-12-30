import type { FurnitureGroup, FurnitureLayout } from '../types/project'

// Furniture groups within one layout. Pure helpers; selection stays a list of
// furniture ids, and a "selected group" is just all of its pieces.

export const MAX_GROUP_DEPTH = 3

export type GroupNode = { kind: 'group'; id: string } | { kind: 'item'; id: string }

export const layoutGroups = (layout: FurnitureLayout): FurnitureGroup[] => layout.groups ?? []

/** Ids of the groups around `groupId`, outermost first, ending with it. */
export function groupChain(groups: FurnitureGroup[], groupId: string | null | undefined): string[] {
  const chain: string[] = []
  let g = groupId ? groups.find((x) => x.id === groupId) : undefined
  while (g && !chain.includes(g.id)) {
    chain.unshift(g.id)
    const parentId = g.parentId
    g = parentId ? groups.find((x) => x.id === parentId) : undefined
  }
  return chain
}

/** A piece's nodes from its outermost group down to itself. */
function nodeChain(layout: FurnitureLayout, itemId: string): GroupNode[] {
  const f = layout.furnitureInstances.find((x) => x.id === itemId)
  if (!f) return []
  const groups = groupChain(layoutGroups(layout), f.groupId).map((id): GroupNode => ({ kind: 'group', id }))
  return [...groups, { kind: 'item', id: itemId }]
}

/** Furniture ids inside a node, in paint order. */
export function nodeLeaves(layout: FurnitureLayout, node: GroupNode): string[] {
  if (node.kind === 'item') return [node.id]
  const groups = layoutGroups(layout)
  return layout.furnitureInstances.filter((f) => groupChain(groups, f.groupId).includes(node.id)).map((f) => f.id)
}

const sameSet = (a: string[], b: readonly string[]) => a.length === b.length && b.every((id) => a.includes(id))

/** What clicking a piece selects: its outermost group, or, once the selection
 * is inside a group, the child of that group holding the piece. */
export function clickTarget(layout: FurnitureLayout, itemId: string, selectedIds: readonly string[]): string[] {
  const chain = nodeChain(layout, itemId)
  if (chain.length === 0) return [itemId]
  let level = 0
  for (let i = chain.length - 2; i >= 0 && selectedIds.length > 0; i--) {
    const leaves = nodeLeaves(layout, chain[i])
    if (selectedIds.every((id) => leaves.includes(id)) && !sameSet(leaves, selectedIds)) {
      level = i + 1
      break
    }
  }
  return nodeLeaves(layout, chain[level])
}

/** What double-clicking a piece selects: one level deeper than the selection. */
export function drillTarget(layout: FurnitureLayout, itemId: string, selectedIds: readonly string[]): string[] {
  const chain = nodeChain(layout, itemId)
  for (let i = chain.length - 2; i >= 0; i--) {
    if (sameSet(nodeLeaves(layout, chain[i]), selectedIds)) return nodeLeaves(layout, chain[i + 1])
  }
  return clickTarget(layout, itemId, selectedIds)
}

/** Each piece in `ids` widened to its outermost group. */
export function widenToGroups(layout: FurnitureLayout, ids: readonly string[]): string[] {
  const out = new Set<string>()
  for (const id of ids) {
    const chain = nodeChain(layout, id)
    for (const leaf of chain.length ? nodeLeaves(layout, chain[0]) : [id]) out.add(leaf)
  }
  return [...out]
}

/** The largest groups or pieces that the selection fully covers. */
export function selectedNodes(layout: FurnitureLayout, selectedIds: readonly string[]): GroupNode[] {
  const sel = new Set(selectedIds)
  const out: GroupNode[] = []
  for (const f of layout.furnitureInstances) {
    if (!sel.has(f.id)) continue
    const node = nodeChain(layout, f.id).find((n) => nodeLeaves(layout, n).every((id) => sel.has(id)))!
    if (!out.some((n) => n.id === node.id)) out.push(node)
  }
  return out
}

function parentOf(layout: FurnitureLayout, node: GroupNode): string | null {
  if (node.kind === 'group') return layoutGroups(layout).find((g) => g.id === node.id)?.parentId ?? null
  return layout.furnitureInstances.find((f) => f.id === node.id)?.groupId ?? null
}

/** Levels of groups in a group's subtree, itself included. */
function groupHeight(groups: FurnitureGroup[], id: string): number {
  return 1 + Math.max(0, ...groups.filter((g) => g.parentId === id).map((g) => groupHeight(groups, g.id)))
}

function nextGroupName(groups: FurnitureGroup[]): string {
  const used = groups.map((g) => Number(/^Group (\d+)$/.exec(g.name)?.[1] ?? 0))
  return `Group ${Math.max(0, ...used) + 1}`
}

/** Wraps the selection in a new group, or returns null if it would nest
 * deeper than MAX_GROUP_DEPTH. Members end up adjacent in paint order. */
export function groupSelection(
  layout: FurnitureLayout,
  selectedIds: readonly string[],
  id: string = crypto.randomUUID(),
): FurnitureLayout | null {
  const nodes = selectedNodes(layout, selectedIds)
  if (nodes.length === 0) return null
  const groups = layoutGroups(layout)
  const chains = nodes.map((n) => groupChain(groups, parentOf(layout, n)))
  const common = chains.reduce((a, c) => a.slice(0, a.findIndex((g, i) => g !== c[i]) >>> 0))
  const below = Math.max(0, ...nodes.map((n) => (n.kind === 'group' ? groupHeight(groups, n.id) : 0)))
  if (common.length + 1 + below > MAX_GROUP_DEPTH) return null

  const groupIds = new Set(nodes.filter((n) => n.kind === 'group').map((n) => n.id))
  const itemIds = new Set(nodes.filter((n) => n.kind === 'item').map((n) => n.id))
  const leaves = new Set(nodes.flatMap((n) => nodeLeaves(layout, n)))
  const furniture = layout.furnitureInstances.map((f) => (itemIds.has(f.id) ? { ...f, groupId: id } : f))
  const top = furniture.findLastIndex((f) => leaves.has(f.id))
  const others = furniture.filter((f) => !leaves.has(f.id))
  const at = furniture.slice(0, top).filter((f) => !leaves.has(f.id)).length
  return {
    ...layout,
    groups: [
      ...groups.map((g) => (groupIds.has(g.id) ? { ...g, parentId: id } : g)),
      { id, name: nextGroupName(groups), parentId: common.at(-1) ?? null },
    ],
    furnitureInstances: [...others.slice(0, at), ...furniture.filter((f) => leaves.has(f.id)), ...others.slice(at)],
  }
}

/** Dissolves the groups the selection fully covers; null if there are none. */
export function ungroupSelection(layout: FurnitureLayout, selectedIds: readonly string[]): FurnitureLayout | null {
  const groups = layoutGroups(layout)
  const gone = new Map(
    selectedNodes(layout, selectedIds)
      .filter((n) => n.kind === 'group')
      .map((n) => [n.id, groups.find((g) => g.id === n.id)!.parentId]),
  )
  if (gone.size === 0) return null
  const lift = (id: string | null | undefined) => (id && gone.has(id) ? gone.get(id)! : (id ?? null))
  return {
    ...layout,
    groups: groups.filter((g) => !gone.has(g.id)).map((g) => ({ ...g, parentId: lift(g.parentId) })),
    furnitureInstances: layout.furnitureInstances.map((f) => (gone.has(f.groupId ?? '') ? { ...f, groupId: lift(f.groupId) } : f)),
  }
}

/** Drops groups left with no pieces and pieces pointing at missing groups. */
export function pruneGroups(layout: FurnitureLayout): FurnitureLayout {
  const groups = layoutGroups(layout)
  if (groups.length === 0) return layout
  const used = new Set(layout.furnitureInstances.flatMap((f) => groupChain(groups, f.groupId)))
  const kept = groups.filter((g) => used.has(g.id))
  const ids = new Set(kept.map((g) => g.id))
  const dangling = layout.furnitureInstances.some((f) => f.groupId && !ids.has(f.groupId))
  if (kept.length === groups.length && !dangling) return layout
  return {
    ...layout,
    groups: kept,
    furnitureInstances: dangling
      ? layout.furnitureInstances.map((f) => (f.groupId && !ids.has(f.groupId) ? { ...f, groupId: null } : f))
      : layout.furnitureInstances,
  }
}

/** Groups whose every piece is in `ids`, for copying along with them. */
export function groupsCoveredBy(layout: FurnitureLayout, ids: readonly string[]): FurnitureGroup[] {
  const set = new Set(ids)
  return layoutGroups(layout).filter((g) => {
    const leaves = nodeLeaves(layout, { kind: 'group', id: g.id })
    return leaves.length > 0 && leaves.every((id) => set.has(id))
  })
}

/** Fresh copies of `copied` groups for a paste into a layout that has
 * `existing` groups, and how to remap a pasted piece's groupId. A copy whose
 * group was not copied whole rejoins that group if it still exists. */
export function cloneGroups(copied: FurnitureGroup[], existing: FurnitureGroup[]) {
  const fresh = new Map(copied.map((g) => [g.id, crypto.randomUUID()]))
  const live = new Set(existing.map((g) => g.id))
  const remap = (id: string | null | undefined): string | null =>
    id ? (fresh.get(id) ?? (live.has(id) ? id : null)) : null
  return { groups: copied.map((g) => ({ ...g, id: fresh.get(g.id)!, parentId: remap(g.parentId) })), remap }
}
