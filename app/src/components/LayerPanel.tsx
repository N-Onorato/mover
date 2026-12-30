import { useState } from 'react'
import { useUIStore } from '../store/uiStore'
import { useProjectStore } from '../store/projectStore'
import { useLibraryStore } from '../store/libraryStore'
import { commit } from '../store/commit'
import { findDefinition } from '../furniture/catalog'
import { findPiece } from '../furniture/resolve'
import type { LayerKey } from '../entities/kinds'
import { objectGroups, patchObject, type ObjectRow } from './objectList'
import styles from './LayerPanel.module.css'

export function LayerPanel() {
  const project = useProjectStore((s) => s.project)
  const pieces = useLibraryStore((s) => s.library.pieces)
  const showLayers = useUIStore((s) => s.showLayers)
  const lockedLayers = useUIStore((s) => s.lockedLayers)
  const toggleVisibility = useUIStore((s) => s.toggleLayerVisibility)
  const toggleLock = useUIStore((s) => s.toggleLayerLock)
  const [collapsed, setCollapsed] = useState<Partial<Record<LayerKey, boolean>>>({})
  const [reorder, setReorder] = useState<Reorder>({ drag: null, drop: null })

  const groups = objectGroups(project, (id) => (findDefinition(id) ?? findPiece(pieces, id))?.name)

  return (
    <div className={styles.panel}>
      <div className={styles.header}>Layers</div>
      <div className={styles.list}>
        {groups.map((g) => (
          <div key={g.layer}>
            <div className={`${styles.row} ${styles.groupRow}`}>
              <button
                className={styles.chevron}
                onClick={() => setCollapsed((c) => ({ ...c, [g.layer]: !c[g.layer] }))}
                title={collapsed[g.layer] ? 'Expand' : 'Collapse'}
              >
                {collapsed[g.layer] ? '▸' : '▾'}
              </button>
              <ToggleButtons
                visible={showLayers[g.layer]}
                locked={lockedLayers[g.layer]}
                onVisible={() => toggleVisibility(g.layer)}
                onLock={() => toggleLock(g.layer)}
                what="layer"
              />
              <span className={styles.label}>{g.label}</span>
              <span className={styles.count}>{g.rows.length || ''}</span>
            </div>
            {!collapsed[g.layer] && g.rows.map((row) => (
                <ItemRow
                  key={row.item.entity.id}
                  row={row}
                  dimmed={!showLayers[g.layer]}
                  reorder={reorder}
                  setReorder={setReorder}
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}

type ReorderKind = 'room' | 'furniture' | 'referenceImage'
/** The row being dragged, and where it would land: above the target row
 * (in front of it) or below (behind it). */
interface Reorder {
  drag: { id: string; kind: ReorderKind } | null
  drop: { id: string; above: boolean } | null
}

function ItemRow({
  row,
  dimmed,
  reorder,
  setReorder,
}: {
  row: ObjectRow
  dimmed: boolean
  reorder: Reorder
  setReorder: (r: Reorder) => void
}) {
  const selected = useUIStore((s) => s.selectedIds.includes(row.item.entity.id))
  const [editing, setEditing] = useState(false)
  const { entity } = row.item

  const select = (e: React.MouseEvent) => {
    const { selectedIds, setSelection } = useUIStore.getState()
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      setSelection(selected ? selectedIds.filter((id) => id !== entity.id) : [...selectedIds, entity.id])
    } else setSelection([entity.id])
  }
  const patch = (p: Parameters<typeof patchObject>[2]) => commit((s) => patchObject(s, row.item, p))

  const { kind } = row.item
  const reorderable = kind !== 'interiorWall' && !editing
  const { drag, drop } = reorder
  const isTarget = reorderable && drag?.kind === kind && drag.id !== entity.id
  const dropEdge = drop?.id === entity.id ? (drop.above ? styles.dropAbove : styles.dropBelow) : ''
  const dnd = reorderable
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => {
          e.dataTransfer.setData('application/mover-layer-row', entity.id)
          e.dataTransfer.effectAllowed = 'move'
          setReorder({ drag: { id: entity.id, kind }, drop: null })
        },
        onDragOver: (e: React.DragEvent) => {
          if (!isTarget) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          const above = e.clientY < r.top + r.height / 2
          if (drop?.id !== entity.id || drop.above !== above) setReorder({ drag, drop: { id: entity.id, above } })
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault()
          if (drag && drop?.id === entity.id) {
            // The list shows top of paint order first, so "above" means later in the array.
            commit((s) => s.reorderEntity(drag.kind, drag.id, entity.id, drop.above))
          }
          setReorder({ drag: null, drop: null })
        },
        onDragEnd: () => setReorder({ drag: null, drop: null }),
      }
    : {}

  return (
    <div
      className={`${styles.row} ${styles.itemRow} ${selected ? styles.selected : ''} ${dimmed || !entity.visible ? styles.dim : ''} ${dropEdge} ${drag?.id === entity.id ? styles.dragging : ''}`}
      style={{ paddingLeft: 30 + row.depth * 16 }}
      onClick={select}
      onDoubleClick={() => row.editable && setEditing(true)}
      {...dnd}
    >
      {row.editable ? (
        <ToggleButtons
          visible={entity.visible}
          locked={entity.locked}
          onVisible={() => patch({ visible: !entity.visible })}
          onLock={() => patch({ locked: !entity.locked })}
          what="item"
        />
      ) : (
        <span className={styles.togglePad} />
      )}
      {editing ? (
        <input
          className={styles.rename}
          defaultValue={row.name}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.stopPropagation()}
          onBlur={(e) => {
            const name = e.currentTarget.value.trim()
            if (name && name !== row.name) patch({ name })
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.currentTarget.value = row.name
              e.currentTarget.blur()
            }
          }}
        />
      ) : (
        <span className={styles.label}>{row.name}</span>
      )}
    </div>
  )
}

function ToggleButtons(props: {
  visible: boolean
  locked: boolean
  onVisible: () => void
  onLock: () => void
  what: 'layer' | 'item'
}) {
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation()
    fn()
  }
  return (
    <>
      <button
        className={`${styles.iconBtn} ${props.visible ? styles.visible : styles.hidden} ${props.visible ? styles.default : ''}`}
        onClick={stop(props.onVisible)}
        onDoubleClick={(e) => e.stopPropagation()}
        title={props.visible ? `Hide ${props.what}` : `Show ${props.what}`}
      >
        {props.visible ? 'V' : '-'}
      </button>
      <button
        className={`${styles.iconBtn} ${props.locked ? styles.locked : styles.default}`}
        onClick={stop(props.onLock)}
        onDoubleClick={(e) => e.stopPropagation()}
        title={props.locked ? `Unlock ${props.what} (becomes selectable)` : `Lock ${props.what} (becomes click-through)`}
      >
        {props.locked ? 'L' : 'U'}
      </button>
    </>
  )
}
