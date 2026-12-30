import { useEffect, useMemo, useRef, useState } from 'react'
import { useUIStore } from '../store/uiStore'
import { useProjectStore } from '../store/projectStore'
import { useHistoryStore } from '../store/historyStore'
import { formatShortcut, matchesShortcut } from '../keyboard/shortcuts'
import { useKeyHandler } from '../keyboard/dispatcher'
import { buildMenus } from './menus'
import { canGroup } from '../project/editActions'
import styles from './MenuBar.module.css'

interface MenuBarProps {
  onOpenSettings?: () => void
  onOpenShortcuts?: () => void
}

export function MenuBar({ onOpenSettings, onOpenShortcuts }: MenuBarProps = {}) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const showGrid = useUIStore((s) => s.showGrid)
  const selectedIds = useUIStore((s) => s.selectedIds)
  const hasSelection = selectedIds.length > 0
  const project = useProjectStore((s) => s.project)
  const canGroupSel = useMemo(() => canGroup(project, selectedIds), [project, selectedIds])
  const canUngroupSel = useMemo(() => canGroup(project, selectedIds, true), [project, selectedIds])
  const snapToGrid = useProjectStore((s) => s.project.settings.snapToGrid)
  const units = useProjectStore((s) => s.project.settings.units)
  const rulerMode = useProjectStore((s) => s.project.settings.rulerMode)
  const canUndo = useHistoryStore((s) => s.past.length > 0)
  const canRedo = useHistoryStore((s) => s.future.length > 0)

  const menus = useMemo(
    () =>
      buildMenus({
        showGrid,
        snapToGrid,
        units,
        rulerMode,
        hasSelection,
        canGroup: canGroupSel,
        canUngroup: canUngroupSel,
        canUndo,
        canRedo,
        onOpenSettings,
        onOpenShortcuts,
      }),
    [
      showGrid,
      snapToGrid,
      units,
      rulerMode,
      hasSelection,
      canGroupSel,
      canUngroupSel,
      canUndo,
      canRedo,
      onOpenSettings,
      onOpenShortcuts,
    ],
  )
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  // Menu shortcuts dispatch from the entries themselves, so an entry can't
  // advertise a dead key (#24). Disabled entries still swallow their key so
  // Backspace/Ctrl+S don't fall through to the browser.
  useKeyHandler((e) => {
    if (e.key === 'Escape') {
      setOpenMenu(null)
      return
    }
    for (const menu of menus) {
      for (const entry of menu.entries) {
        if (entry === 'separator' || !entry.shortcutId) continue
        // App owns '?'.
        if (entry.shortcutId === 'help.shortcuts') continue
        if (!matchesShortcut(e, entry.shortcutId)) continue
        e.preventDefault()
        if (!entry.disabled) entry.onSelect?.()
        return
      }
    }
  })

  return (
    <div className={styles.menuBar} ref={rootRef}>
      {menus.map((menu) => (
        <div
          key={menu.label}
          className={`${styles.menuItem} ${openMenu === menu.label ? styles.open : ''}`}
        >
          <div
            className={styles.menuLabel}
            onClick={() => setOpenMenu(openMenu === menu.label ? null : menu.label)}
            onMouseEnter={() => {
              if (openMenu !== null) setOpenMenu(menu.label)
            }}
          >
            {menu.label}
          </div>
          {openMenu === menu.label && (
            <div className={styles.dropdown}>
              {menu.entries.map((entry, i) =>
                entry === 'separator' ? (
                  <div key={i} className={styles.separator} />
                ) : (
                  <button
                    key={entry.label}
                    className={styles.entry}
                    disabled={entry.disabled}
                    onClick={() => {
                      entry.onSelect?.()
                      setOpenMenu(null)
                    }}
                  >
                    <span>
                      {entry.checked !== undefined && (
                        <span className={styles.check}>{entry.checked ? '✓' : ''}</span>
                      )}
                      {entry.label}
                    </span>
                    {entry.shortcutId && (
                      <span className={styles.shortcut}>{formatShortcut(entry.shortcutId)}</span>
                    )}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
