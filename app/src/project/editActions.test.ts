import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copySelection, cutSelection, duplicateSelection, nudgeSelection, pasteClipboard } from './editActions'
import { activeFurnitureInstances } from './layouts'
import { useProjectStore } from '../store/projectStore'
import { useUIStore } from '../store/uiStore'
import { useHistoryStore } from '../store/historyStore'
import type { FurnitureInstance, InteriorWall, Room } from '../types/project'

const furn: FurnitureInstance = {
  id: 'f1', definitionId: 'd', x: 0, y: 0, width: 10, depth: 10, rotation: 0,
  fillColor: '#fff', label: null, locked: false, visible: true,
}
const room: Room = {
  id: 'r1', name: '', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
  wallThickness: 4, fillColor: '#eee', wallColor: '#333', locked: false, visible: true,
}
const wall: InteriorWall = {
  id: 'w1', roomId: 'r1', a: { x: 0, y: 5 }, b: { x: 10, y: 5 }, thickness: 4, locked: false, visible: true,
}

const project = () => useProjectStore.getState().project
const furniture = () => activeFurnitureInstances(project())
const select = (...ids: string[]) => useUIStore.setState({ selectedIds: ids })

beforeEach(() => {
  useHistoryStore.getState().clear()
  useUIStore.setState({ selectedIds: [] })
  useProjectStore.setState((s) => ({
    project: {
      ...s.project,
      settings: { ...s.project.settings, gridSize: 12 },
      rooms: [room],
      interiorWalls: [wall],
      referenceImages: [],
      furnitureLayouts: [{ id: 'l1', name: 'A', furnitureInstances: [furn] }],
      activeFurnitureLayoutId: 'l1',
    },
  }))
})

describe('copy / paste', () => {
  it('pastes offset copies with new ids, one grid step further each time, and selects them', () => {
    select('f1')
    copySelection()
    pasteClipboard()
    pasteClipboard()
    const [, a, b] = furniture()
    expect([a.x, b.x]).toEqual([12, 24])
    expect(new Set([furn.id, a.id, b.id]).size).toBe(3)
    expect(useUIStore.getState().selectedIds).toEqual([b.id])
  })

  it('brings a room’s interior walls along, re-anchored to the copy', () => {
    select('r1')
    copySelection()
    pasteClipboard()
    const newRoom = project().rooms[1]
    const newWall = project().interiorWalls[1]
    expect(newWall.roomId).toBe(newRoom.id)
    expect(newWall.a).toEqual({ x: 12, y: 17 })
    expect(useUIStore.getState().selectedIds).toEqual([newRoom.id])
  })

  it('is one undo step per paste', () => {
    select('f1')
    copySelection()
    pasteClipboard()
    const restored = useHistoryStore.getState().undo(project())!
    expect(activeFurnitureInstances(restored)).toHaveLength(1)
  })

  it('cut removes the selection and pastes it back in place first', () => {
    select('f1')
    cutSelection()
    expect(furniture()).toHaveLength(0)
    pasteClipboard()
    expect(furniture()[0]).toMatchObject({ x: 0, y: 0 })
  })
})

describe('duplicate', () => {
  it('copies one grid step over without touching the clipboard', () => {
    select('r1')
    copySelection()
    select('f1')
    duplicateSelection()
    expect(furniture()[1]).toMatchObject({ x: 12, y: 12 })
    pasteClipboard()
    expect(project().rooms).toHaveLength(2)
  })
})

describe('nudge', () => {
  it('moves the selection and merges rapid repeats into one undo step', () => {
    vi.useFakeTimers()
    select('r1')
    nudgeSelection(1, 0)
    nudgeSelection(1, 0)
    expect(project().rooms[0].points[0]).toEqual({ x: 2, y: 0 })
    expect(project().interiorWalls[0].a).toEqual({ x: 2, y: 5 })
    expect(useHistoryStore.getState().past).toHaveLength(1)
    vi.advanceTimersByTime(2000)
    nudgeSelection(0, 1)
    expect(useHistoryStore.getState().past).toHaveLength(2)
    vi.useRealTimers()
  })
})
