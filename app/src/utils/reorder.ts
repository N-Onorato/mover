/** Moves the item with `id` next to `targetId`: after it when `after`, else before.
 * Returns the same array if either id is missing or nothing moves. */
export function moveNextTo<T extends { id: string }>(list: T[], id: string, targetId: string, after: boolean): T[] {
  const item = list.find((x) => x.id === id)
  if (!item || id === targetId || !list.some((x) => x.id === targetId)) return list
  const rest = list.filter((x) => x.id !== id)
  const at = rest.findIndex((x) => x.id === targetId) + (after ? 1 : 0)
  const next = [...rest.slice(0, at), item, ...rest.slice(at)]
  return next.every((x, i) => x === list[i]) ? list : next
}
