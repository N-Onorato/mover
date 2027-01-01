import { commit } from '../store/commit'
import { useRef, useEffect, useState, useCallback } from 'react'
import type Konva from 'konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { Stage } from 'react-konva'
import { useProjectStore } from '../store/projectStore'
import { useUIStore } from '../store/uiStore'
import { createFurnitureInstance } from '../furniture/catalog'
import { resolveDefinition } from '../furniture/resolve'
import { GridLayer } from './layers/GridLayer'
import { ReferenceImageLayer } from './layers/ReferenceImageLayer'
import { RoomLayer } from './layers/RoomLayer'
import { InteriorWallLayer } from './layers/InteriorWallLayer'
import { HighlightLayer } from './layers/HighlightLayer'
import { FurnitureLayer } from './layers/FurnitureLayer'
import { SelectionLayer } from './layers/SelectionLayer'
import { DropPreviewLayer } from './layers/DropPreviewLayer'
import { Rulers } from './Rulers'
import { DrawingControls } from './DrawingControls'
import { FlowIndicator } from './FlowIndicator'
import { TOOLS } from './tools'
import type { PointerModifiers } from './tools/types'
import type { FurnitureInstance, Point } from '../types/project'
import { pixelsPerUnitFor } from '../utils/scale'
import { setStage } from './stageRegistry'
import { matchesShortcut } from '../keyboard/shortcuts'
import { useKeyHandler } from '../keyboard/dispatcher'
import { toWorld, snapWorld, pointerToWorld, livePixelsPerUnit } from './pointerToWorld'
import { useMouseGestures } from './useMouseGestures'
import { useTouchGestures } from './useTouchGestures'
import styles from './LayoutCanvas.module.css'

/** Handlers for the active tool, read live so callbacks never close over a stale tool. */
function activeTool() {
  return TOOLS[useUIStore.getState().activeTool]
}

function cancelActiveToolGesture() {
  activeTool().onGestureCancel?.()
}

function getModifiers(e: KonvaEventObject<PointerEvent>): PointerModifiers {
  return { shift: e.evt.shiftKey, ctrl: e.evt.ctrlKey }
}

/** Where a catalog piece dropped at a screen point lands: centered on the
 * cursor, then its top-left snapped so the edges line up with the grid. Ctrl
 * flips snapping, as it does for pointer events. */
function furnitureLanding(defId: string, screenPos: Point, ctrl: boolean): FurnitureInstance | null {
  const def = resolveDefinition(defId)
  if (!def) return null
  const { snapToGrid, units } = useProjectStore.getState().project.settings
  const instance = createFurnitureInstance(def, toWorld(screenPos, false), units)
  return snapToGrid !== ctrl ? { ...instance, ...snapWorld(instance) } : instance
}

/** Shared placement path for catalog drag-drop and tap-to-place. */
function placeFurnitureAt(defId: string, screenPos: Point, ctrl: boolean) {
  const instance = furnitureLanding(defId, screenPos, ctrl)
  if (!instance) return
  commit((s) => s.addFurniture(instance))
  useUIStore.getState().setSelection([instance.id])
}

export function LayoutCanvas() {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const [size, setSize] = useState({ width: 800, height: 600 })

  const view = useUIStore((s) => s.view)
  const toolId = useUIStore((s) => s.activeTool)
  const showGrid = useUIStore((s) => s.showGrid)
  const settings = useProjectStore((s) => s.project.settings)

  const pixelsPerUnit = pixelsPerUnitFor(view.scale)

  const mouse = useMouseGestures(stageRef, containerRef)
  const touch = useTouchGestures(containerRef, cancelActiveToolGesture)
  const { isSpaceHeld } = mouse

  // Sync container size
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setSize({ width, height })
      useUIStore.getState().setCanvasSize({ width, height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Expose the stage to non-canvas UI (e.g. menu bar export actions)
  useEffect(() => {
    setStage(stageRef.current)
    return () => setStage(null)
  }, [])

  // Space-drag pan (SHORTCUTS['canvas.pan']), placement cancel, tool keys.
  useKeyHandler((e) => {
    if (e.code === 'Space') {
      isSpaceHeld.current = true
      e.preventDefault()
      return
    }
    if (matchesShortcut(e, 'drawing.cancel') && useUIStore.getState().pendingPlacementDefId) {
      useUIStore.getState().setPendingPlacement(null)
      return
    }
    activeTool().onKeyDown(e)
  })
  useEffect(() => {
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === 'Space') isSpaceHeld.current = false
    }
    window.addEventListener('keyup', onKeyUp)
    return () => window.removeEventListener('keyup', onKeyUp)
  }, [isSpaceHeld])

  const handlePointerDown = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      // Konva's canvas isn't a native focusable element, so clicking it never
      // blurs a focused input on its own. Without this, document.activeElement
      // stays on a PropertiesPanel field after the user clicks the canvas, and
      // every subsequent keydown (Delete/Backspace) keeps getting swallowed by
      // the "don't hijack typing" guards in MenuBar/LayoutCanvas keydown handlers.
      const active = document.activeElement
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
        active.blur()
      }
      if (touch.onDown(e)) {
        // A second finger turns this into a pinch, which supersedes any pan.
        if (e.evt.pointerType === 'touch') mouse.endPan()
        return
      }
      if (mouse.onDown(e)) return

      const button = e.evt.button
      if (button === 2) {
        activeTool().onRightClick()
        return
      }
      if (button === 0) {
        const stage = stageRef.current!
        const pos = stage.getPointerPosition()!
        // Armed tap-to-place from the catalog takes priority over the active
        // tool: place the pending furniture at the tap point and disarm.
        const pendingDefId = useUIStore.getState().pendingPlacementDefId
        if (pendingDefId) {
          placeFurnitureAt(pendingDefId, pos, e.evt.ctrlKey)
          useUIStore.getState().setPendingPlacement(null)
          return
        }
        const worldPt = pointerToWorld(e, stage)
        const mods = getModifiers(e)
        activeTool().onPointerDown(worldPt, toWorld(pos, false), livePixelsPerUnit(), mods)
        touch.onToolDispatched(e)
        mouse.recordToolPoint(e, worldPt, mods)
      }
    },
    [touch, mouse],
  )

  const handlePointerMove = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      if (touch.onMove(e)) return
      if (mouse.onMove(e, touch.hasTouches())) return
      const worldPt = pointerToWorld(e, stageRef.current!)
      const mods = getModifiers(e)
      activeTool().onPointerMove(worldPt, livePixelsPerUnit(), mods)
      mouse.recordToolPoint(e, worldPt, mods)
    },
    [touch, mouse],
  )

  const handlePointerUp = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      if (touch.onUp(e)) return
      // Released outside the canvas: commit at the last in-canvas position,
      // exactly like a release there.
      const outsidePt = mouse.release(e)
      if (mouse.endPan()) return
      if (e.evt.button === 0) {
        const worldPt = outsidePt ?? pointerToWorld(e, stageRef.current!)
        activeTool().onPointerUp(worldPt, livePixelsPerUnit(), getModifiers(e))
      }
    },
    [touch, mouse],
  )

  const handlePointerCancel = useCallback(
    (e: KonvaEventObject<PointerEvent>) => {
      // Mouse/pen: the browser took the pointer away; resolve the gesture at
      // its last in-canvas position rather than leaving it half-finished.
      if (!touch.onCancel(e)) mouse.endGesture()
    },
    [touch, mouse],
  )

  function containerPos(e: React.DragEvent<HTMLDivElement>): Point | null {
    const rect = containerRef.current?.getBoundingClientRect()
    return rect ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : null
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    const drag = useUIStore.getState().furnitureDrag
    const pos = containerPos(e)
    if (!drag || !pos) return
    useUIStore.getState().setFurnitureDrag({ ...drag, landing: furnitureLanding(drag.defId, pos, e.ctrlKey) })
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    const drag = useUIStore.getState().furnitureDrag
    if (drag) useUIStore.getState().setFurnitureDrag({ ...drag, landing: null })
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    useUIStore.getState().setFurnitureDrag(null)
    const defId = e.dataTransfer.getData('application/mover-furniture')
    const pos = containerPos(e)
    if (defId && pos) placeFurnitureAt(defId, pos, e.ctrlKey)
  }

  const cursorStyle = toolId === 'room' || toolId === 'interiorWall' ? 'crosshair' : 'default'

  return (
    <div
      ref={containerRef}
      className={styles.container}
      onWheel={mouse.handleWheel}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{ background: settings.backgroundColor, cursor: cursorStyle }}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={view.x}
        y={view.y}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onMouseLeave={() => useUIStore.getState().setHoveredFurnitureId(null)}
        onContextMenu={(e) => e.evt.preventDefault()}
      >
        {showGrid && (
          <GridLayer
            pixelsPerUnit={pixelsPerUnit}
            gridSize={settings.gridSize}
            viewX={view.x}
            viewY={view.y}
            zoom={view.scale}
            width={size.width}
            height={size.height}
            units={settings.units}
            rulerMode={settings.rulerMode}
          />
        )}
        <ReferenceImageLayer pixelsPerUnit={pixelsPerUnit} />
        <RoomLayer pixelsPerUnit={pixelsPerUnit} />
        <InteriorWallLayer pixelsPerUnit={pixelsPerUnit} units={settings.units} />
        <FurnitureLayer pixelsPerUnit={pixelsPerUnit} />
        <HighlightLayer pixelsPerUnit={pixelsPerUnit} />
        <SelectionLayer pixelsPerUnit={pixelsPerUnit} units={settings.units} />
        <DropPreviewLayer pixelsPerUnit={pixelsPerUnit} />
      </Stage>
      <Rulers
        pixelsPerUnit={pixelsPerUnit}
        gridSize={settings.gridSize}
        viewX={view.x}
        viewY={view.y}
        zoom={view.scale}
        width={size.width}
        height={size.height}
        units={settings.units}
        rulerMode={settings.rulerMode}
      />
      <FlowIndicator />
      <DrawingControls />
    </div>
  )
}
