# TODO

Short backlog. One themed branch/PR per chunk; delete items as they ship. Keep docs and comments brief.

## Cleanup
- One keyboard dispatcher: 7 components add their own `keydown` listener (App, LayoutCanvas, Toolbar, MenuBar, LayoutTabs, ShortcutSheet, ExportPngDialog), each re-checking `isTypingTarget`. Route through `keyboard/shortcuts.ts` with a modal priority stack.
- Per-entity-kind registry (hit test, bounds, move, rotate, drag preview) so SelectTool, `removeEntities`, `computeSelectionBox`, `canvas/layers/dragPreview.ts` and PropertiesPanel stop branching per kind by hand. Do before groups/circles.
- `commit(fn)` helper wrapping `historyStore.pushSnapshot` + mutation; ~13 call sites push manually today.
- "Import image" is an action, not a tool (`selectTool` special-cases `'image'` in `components/toolbarTools.ts`).
- Move `furnitureCorners`/`imageCorners`/etc. out of `SelectTool.ts` into a geometry module.
- Drop `uiStore.interactionMode` (duplicates `dragState.kind`).
- Trim `specs/` when touching them; architecture.md's file tree is stale.

## Bugs
- Dropped furniture shifts: `LayoutCanvas.handleDrop` snaps the drop point (the item's center) to grid, then `createFurnitureInstance` offsets by half size. Snap the edges/corner instead. Drag ghost size is also clamped (24-320px) so it may not match.
- Long decimals: round width/depth to 0.1 on resize commit; `PlaceableItem` shows raw `{width}"` even in metric - use `formatLength`.

## Features
- Copy/paste, duplicate (Ctrl+D), arrow-key nudge
- Object list panel like Figma (order, groups, per-item visibility/lock, rename) replacing category-only LayerPanel
- Per-object z-order (paint order + reversed hit-test)
- Groups (move/select together)
- Circular/ellipse furniture (`FurnitureShape` has an unused `path` variant; only rects render)
- Clearer Room / Interior Wall onboarding (interior wall silently needs first click inside an unlocked room)
- Annotations (type kept in schema; tool/layer removed)
- Doors/windows, room area labels
