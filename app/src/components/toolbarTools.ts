import type { Tool } from '../store/uiStore'
import type { ShortcutId } from '../keyboard/shortcuts'

/** Toolbar order; each tool's number key (#24) comes from the shortcut
 * registry. The 'image' tool isn't listed: it's the import flow, started by
 * the toolbar's Import button (and File menu), not picked directly. */
export const TOOLBAR_TOOLS: { id: Exclude<Tool, 'image'>; label: string; shortcutId: ShortcutId }[] = [
  { id: 'select', label: 'Select', shortcutId: 'tool.select' },
  { id: 'room', label: 'Room', shortcutId: 'tool.room' },
  { id: 'interiorWall', label: 'Interior Wall', shortcutId: 'tool.interiorWall' },
]
