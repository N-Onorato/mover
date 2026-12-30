import { commit } from '../store/commit'
import { ZOOM_STEP } from '../utils/scale'
import { useKeyHandler } from '../keyboard/dispatcher'
import { useUIStore } from '../store/uiStore'
import { useProjectStore } from '../store/projectStore'
import { formatShortcut, matchesShortcut } from '../keyboard/shortcuts'
import { TOOLBAR_TOOLS } from './toolbarTools'
import { startImageImport } from '../canvas/tools/ImageTool'
import styles from './Toolbar.module.css'

interface Props {
  /** Present only in the narrow-screen layout: toggles the catalog drawer. */
  onToggleCatalog?: () => void
  /** Present only in the narrow-screen layout: toggles the layers/properties drawer. */
  onTogglePanels?: () => void
}

export function Toolbar({ onToggleCatalog, onTogglePanels }: Props = {}) {
  const activeTool = useUIStore((s) => s.activeTool)
  const scale = useUIStore((s) => s.view.scale)
  const zoomBy = useUIStore((s) => s.zoomBy)
  const snapToGrid = useProjectStore((s) => s.project.settings.snapToGrid)

  useKeyHandler((e) => {
    if (e.repeat) return
    const tool = TOOLBAR_TOOLS.find((t) => matchesShortcut(e, t.shortcutId))
    if (!tool) return
    e.preventDefault()
    useUIStore.getState().setActiveTool(tool.id)
  })

  const handleToggleSnapToGrid = () => {
    commit((s) => s.toggleSnapToGrid())
  }

  return (
    <div className={styles.toolbar}>
      {onToggleCatalog && (
        <button className={styles.toolBtn} onClick={onToggleCatalog}>
          Catalog
        </button>
      )}
      <div className={styles.tools}>
        {TOOLBAR_TOOLS.map((t) => (
          <button
            key={t.id}
            className={`${styles.toolBtn} ${activeTool === t.id ? styles.active : ''}`}
            onClick={() => useUIStore.getState().setActiveTool(t.id)}
            title={`${t.label} (${formatShortcut(t.shortcutId)})`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <button
        className={`${styles.toolBtn} ${activeTool === 'image' ? styles.active : ''}`}
        onClick={startImageImport}
        title={`Import a reference image to trace over (${formatShortcut('importImage')})`}
      >
        Import image…
      </button>
      <div className={styles.zoom}>
        <button
          className={`${styles.toolBtn} ${snapToGrid ? styles.active : ''}`}
          onClick={handleToggleSnapToGrid}
          title="Snap to Grid"
        >
          Snap
        </button>
        <button
          className={styles.zoomBtn}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          +
        </button>
        <span>{Math.round(scale * 100)}%</span>
        <button
          className={styles.zoomBtn}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        >
          -
        </button>
        {onTogglePanels && (
          <button className={styles.toolBtn} onClick={onTogglePanels}>
            Panels
          </button>
        )}
      </div>
    </div>
  )
}
