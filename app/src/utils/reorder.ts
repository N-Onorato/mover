/** Moves the items in `ids` as one block next to the `targetIds` block: after
 * it when `after`, else before. Returns the same array if nothing moves. */
export function moveBlock<T extends { id: string }>(list: T[], ids: string[], targetIds: string[], after: boolean): T[] {
  const moving = new Set(ids)
  const target = new Set(targetIds)
  if (!list.some((x) => moving.has(x.id)) || !list.some((x) => target.has(x.id)) || ids.some((id) => target.has(id)))
    return list
  const rest = list.filter((x) => !moving.has(x.id))
  const at = after ? rest.findLastIndex((x) => target.has(x.id)) + 1 : rest.findIndex((x) => target.has(x.id))
  const next = [...rest.slice(0, at), ...list.filter((x) => moving.has(x.id)), ...rest.slice(at)]
  return next.every((x, i) => x === list[i]) ? list : next
}

export const moveNextTo = <T extends { id: string }>(list: T[], id: string, targetId: string, after: boolean): T[] =>
  moveBlock(list, [id], [targetId], after)
