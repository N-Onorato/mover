# TODO

Short backlog. One themed branch/PR per chunk; delete items as they ship. Keep docs and comments brief.

## Cleanup
- Click hit-testing in SelectTool.onPointerDown is still one hand-written loop per kind; fold body hits into `entities/kinds.ts` when adding a kind.
- `commit(fn)` helper wrapping `historyStore.pushSnapshot` + mutation; ~13 call sites push manually today.
- "Import image" is an action, not a tool (`selectTool` special-cases `'image'` in `components/toolbarTools.ts`).
- Drop `uiStore.interactionMode` (duplicates `dragState.kind`).
- Trim `specs/` when touching them; architecture.md's file tree is stale.

## Bugs
- Metric projects place catalog pieces with inch values as cm (60" sofa -> 60 cm); `definitionDefaults` never converts.

## Features
- Copy/paste, duplicate (Ctrl+D), arrow-key nudge
- Object list panel like Figma (order, groups, per-item visibility/lock, rename) replacing category-only LayerPanel
- Per-object z-order (paint order + reversed hit-test)
- Groups (move/select together)
- Circular/ellipse furniture (`FurnitureShape` has an unused `path` variant; only rects render)
- Clearer Room / Interior Wall onboarding (interior wall silently needs first click inside an unlocked room)
- Annotations (type kept in schema; tool/layer removed)
- Doors/windows, room area labels
