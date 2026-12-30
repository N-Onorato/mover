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
            {!collapsed[g.layer] && g.rows.map((row) => <ItemRow key={row.item.entity.id} row={row} dimmed={!showLayers[g.layer]} />)}
          </div>
        ))}
      </div>
    </div>
  )
}

function ItemRow({ row, dimmed }: { row: ObjectRow; dimmed: boolean }) {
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

  return (
    <div
      className={`${styles.row} ${styles.itemRow} ${selected ? styles.selected : ''} ${dimmed || !entity.visible ? styles.dim : ''}`}
      style={{ paddingLeft: 30 + row.depth * 16 }}
      onClick={select}
      onDoubleClick={() => row.editable && setEditing(true)}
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
