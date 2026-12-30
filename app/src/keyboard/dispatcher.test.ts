import { describe, expect, it, vi } from 'vitest'
import { dispatchBubble, dispatchCapture, registerKeyHandler } from './dispatcher'

function key(k: string) {
  return {
    key: k,
    target: null,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent
}

describe('keyboard dispatcher', () => {
  it('runs app handlers in mount order until one returns true', () => {
    const calls: string[] = []
    const offA = registerKeyHandler(() => void calls.push('a'))
    const offB = registerKeyHandler(() => (calls.push('b'), true))
    const offC = registerKeyHandler(() => void calls.push('c'))
    dispatchBubble(key('x'))
    expect(calls).toEqual(['a', 'b'])
    offA(); offB(); offC()
  })

  it('newest overlay runs first; a handled key stops there', () => {
    const calls: string[] = []
    const offOld = registerKeyHandler(() => void calls.push('old'), { overlay: true })
    const offNew = registerKeyHandler(() => (calls.push('new'), true), { overlay: true })
    const e = key('Escape')
    dispatchCapture(e)
    expect(calls).toEqual(['new'])
    expect(e.stopPropagation).toHaveBeenCalled()
    offOld(); offNew()
  })

  it('a modal blocks lower overlays and swallows unhandled keys', () => {
    const below = vi.fn()
    const offBelow = registerKeyHandler(below, { overlay: true })
    const offModal = registerKeyHandler(() => {}, { modal: true })
    const e = key('Delete')
    dispatchCapture(e)
    expect(below).not.toHaveBeenCalled()
    expect(e.stopPropagation).toHaveBeenCalled()
    expect(e.preventDefault).toHaveBeenCalled()
    offBelow(); offModal()
  })

  it('unregistered handlers stop receiving keys', () => {
    const h = vi.fn()
    registerKeyHandler(h)()
    dispatchBubble(key('x'))
    expect(h).not.toHaveBeenCalled()
  })
})
