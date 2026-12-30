import { useState } from 'react'
import { useUIStore } from '../store/uiStore'
import { useProjectStore } from '../store/projectStore'
import { useLibraryStore } from '../store/libraryStore'
import { commit } from '../store/commit'
import { useSnapshotOnce } from '../hooks/useSnapshotOnce'
import { findDefinition } from '../furniture/catalog'
import { findPiece } from '../furniture/resolve'
import { objectGroups, patchRow, type ObjectRow, type ReorderKind } from './objectList'
import { findEntity, kindDef } from '../entities/kinds'
import { viewCentering } from '../utils/scale'
import styles from './LayerPanel.module.css'

export function LayerPanel() {
  const project = useProjectStore((s) => s.project)
  const pieces = useLibraryStore((s) => s.library.pieces)
  const showLayers = useUIStore((s) => s.showLayers)
  const lockedLayers = useUIStore((s) => s.lockedLayers)
  const toggleVisibility = useUIStore((s) => s.toggleLayerVisibility)
  const toggleLock = useUIStore((s) => s.toggleLayerLock)
  // Collapsed layer groups and rooms, by layer key or room id.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const toggle = (key: string) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (!next.delete(key)) next.add(key)
      return next
    })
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
                onClick={() => toggle(g.layer)}
                title={collapsed.has(g.layer) ? 'Expand' : 'Collapse'}
              >
                <Chevron open={!collapsed.has(g.layer)} />
              </button>
              <ToggleButtons
                visible={showLayers[g.layer]}
                locked={lockedLayers[g.layer]}
                onVisible={() => toggleVisibility(g.layer)}
                onLock={() => toggleLock(g.layer)}
                what="layer"
              />
              <span className={`${styles.label} ${styles.groupLabel}`} onClick={() => toggle(g.layer)}>
                {g.label}
              </span>
              <span className={styles.count}>{g.rows.filter((r) => r.depth === 0).length || ''}</span>
            </div>
            {!collapsed.has(g.layer) &&
              g.rows
                .filter((row) => !row.parents.some((k) => collapsed.has(k)))
                .map((row) => (
                <ItemRow
                  key={row.key}
                  row={row}
                  dimmed={!showLayers[g.layer]}
                  reorder={reorder}
                  setReorder={setReorder}
                  chevron={
                    g.rows.some((r) => r.parents.at(-1) === row.key)
                      ? { open: !collapsed.has(row.key), toggle: () => toggle(row.key) }
                      : undefined
                  }
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The row being dragged, and where it would land: above the target row
 * (in front of it) or below (behind it). */
interface Reorder {
  drag: { key: string; ids: string[]; kind: ReorderKind; scope: string } | null
  drop: { id: string; above: boolean } | null
}

function ItemRow({
  row,
  dimmed,
  reorder,
  setReorder,
  chevron,
}: {
  chevron?: { open: boolean; toggle: () => void }
  row: ObjectRow
  dimmed: boolean
  reorder: Reorder
  setReorder: (r: Reorder) => void
}) {
  const selected = useUIStore((s) => row.ids.every((id) => s.selectedIds.includes(id)))
  const [editing, setEditing] = useState(false)

  const select = (e: React.MouseEvent) => {
    const { selectedIds, setSelection } = useUIStore.getState()
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      const rest = selectedIds.filter((id) => !row.ids.includes(id))
      setSelection(selected ? rest : [...rest, ...row.ids])
    } else setSelection(row.ids)
  }
  const patch = (p: Parameters<typeof patchRow>[2]) => commit((s) => patchRow(s, row, p))
  const centerView = () => {
    const ui = useUIStore.getState()
    const { project } = useProjectStore.getState()
    const points = row.ids.flatMap((id) => {
      const it = findEntity(project, id)
      return it ? kindDef(it.kind).outline(it.entity as never) : []
    })
    if (points.length) ui.setView(viewCentering(points, ui.view, ui.canvasSize.width, ui.canvasSize.height))
  }
  // A colour drag fires many changes; snapshot once per picker session.
  const colorSnapshot = useSnapshotOnce()

  const { key } = row
  const order = editing ? undefined : row.reorder
  const { drag, drop } = reorder
  const isTarget = !!order && drag?.kind === order.kind && drag.scope === order.scope && drag.key !== key
  const dropEdge = drop?.id === key ? (drop.above ? styles.dropAbove : styles.dropBelow) : ''
  const dnd = order
    ? {
        draggable: true,
        onDragStart: (e: React.DragEvent) => {
          e.stopPropagation()
          e.dataTransfer.setData('application/mover-layer-row', key)
          e.dataTransfer.effectAllowed = 'move'
          setReorder({ drag: { key, ids: row.ids, ...order }, drop: null })
        },
        onDragOver: (e: React.DragEvent) => {
          if (!isTarget) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          const above = e.clientY < r.top + r.height / 2
          if (drop?.id !== key || drop.above !== above) setReorder({ drag, drop: { id: key, above } })
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault()
          if (drag && drop?.id === key) {
            // The list shows top of paint order first, so "above" means later in the array.
            commit((s) => s.reorderEntities(drag.kind, drag.ids, row.ids, drop.above))
          }
          setReorder({ drag: null, drop: null })
        },
        onDragEnd: () => setReorder({ drag: null, drop: null }),
      }
    : {}

  return (
    <div
      className={`${styles.row} ${styles.itemRow} ${selected ? styles.selected : ''} ${dimmed || !row.visible ? styles.dim : ''} ${dropEdge} ${drag?.key === key ? styles.dragging : ''}`}
      style={{ paddingLeft: 12 + row.depth * 20 }}
      onClick={select}
      onDoubleClick={centerView}
      {...dnd}
    >
      {chevron ? (
        <button
          className={styles.chevron}
          onClick={(e) => {
            e.stopPropagation()
            chevron.toggle()
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          title={chevron.open ? 'Collapse' : 'Expand'}
        >
          <Chevron open={chevron.open} />
        </button>
      ) : (
        <span className={styles.chevron} />
      )}
      {row.editable ? (
        <ToggleButtons
          visible={row.visible}
          locked={row.locked}
          onVisible={() => patch({ visible: !row.visible })}
          onLock={() => patch({ locked: !row.locked })}
          what={row.group ? 'group' : 'item'}
        />
      ) : (
        <span className={styles.togglePad} />
      )}
      <span
        className={`${styles.swatch} ${'group' in row.swatch ? styles.groupSwatch : ''}`}
        style={
          'src' in row.swatch
            ? { backgroundImage: `url("${row.swatch.src}")` }
            : 'fill' in row.swatch
              ? { background: row.swatch.fill, borderColor: row.swatch.stroke }
              : undefined
        }
      >
        {row.editable && 'fill' in row.swatch && (
          <input
            type="color"
            className={styles.swatchInput}
            value={row.swatch.fill}
            title="Change colour"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onPointerDown={colorSnapshot.take}
            onChange={(e) => patchRow(useProjectStore.getState(), row, { fillColor: e.target.value })}
            onBlur={colorSnapshot.release}
          />
        )}
      </span>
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
        <span
          className={styles.label}
          onDoubleClick={(e) => {
            if (!row.editable) return
            e.stopPropagation()
            setEditing(true)
          }}
        >
          {row.name}
        </span>
      )}
    </div>
  )
}

function ToggleButtons(props: {
  visible: boolean
  locked: boolean
  onVisible: () => void
  onLock: () => void
  what: 'layer' | 'group' | 'item'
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

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className={open ? styles.open : undefined} aria-hidden>
      <path d="M3 1.5 L7 5 L3 8.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
