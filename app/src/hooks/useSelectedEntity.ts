import { useProjectStore } from '../store/projectStore'
import { useUIStore } from '../store/uiStore'
import { findEntity, type AnyEntity } from '../entities/kinds'

/** The single selected entity, or null when zero or several are selected.
 * Selectors return the stable entity reference and kind, so callers only
 * re-render when the selected entity itself changes. */
export function useSelectedEntity(): AnyEntity | null {
  const id = useUIStore((s) => (s.selectedIds.length === 1 ? s.selectedIds[0] : null))
  const entity = useProjectStore((s) => (id ? (findEntity(s.project, id)?.entity ?? null) : null))
  const kind = useProjectStore((s) => (id ? (findEntity(s.project, id)?.kind ?? null) : null))
  return entity && kind ? ({ kind, entity } as AnyEntity) : null
}
