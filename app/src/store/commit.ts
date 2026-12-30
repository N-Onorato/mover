import { useHistoryStore } from './historyStore'
import { useProjectStore } from './projectStore'

type ProjectState = ReturnType<typeof useProjectStore.getState>

/** One undoable project change: snapshots the project, then applies `mutate`.
 * Use for every user-level edit; drags call it once on pointer-up. */
export function commit(mutate: (store: ProjectState) => void): void {
  useHistoryStore.getState().pushSnapshot(useProjectStore.getState().project)
  mutate(useProjectStore.getState())
}
