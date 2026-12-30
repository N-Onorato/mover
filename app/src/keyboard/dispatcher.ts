import { useEffect, useRef } from 'react'
import { findShortcut, isTypingTarget } from './shortcuts'

/** Return true when the key was handled: nothing after it sees the event. */
export type KeyHandler = (e: KeyboardEvent) => boolean | void

interface Entry {
  handler: KeyHandler
  modal: boolean
}

// Overlays (open menus, dialogs) run first, newest on top, in the capture
// phase so they beat focused elements; a modal one swallows every key it
// doesn't let through to a text field. App handlers run in the bubble phase,
// in mount order, and never see keys aimed at a text field.
const overlays: Entry[] = []
const app: Entry[] = []

export function dispatchCapture(e: KeyboardEvent) {
  for (let i = overlays.length - 1; i >= 0; i--) {
    const { handler, modal } = overlays[i]
    if (handler(e)) {
      e.stopPropagation()
      e.preventDefault()
      return
    }
    if (modal) {
      if (isTypingTarget(e.target)) return
      e.stopPropagation()
      // Keep swallowed chords (Ctrl+S, Ctrl+=) from the browser's own binding.
      if (findShortcut(e, 'global')) e.preventDefault()
      return
    }
  }
}

export function dispatchBubble(e: KeyboardEvent) {
  if (isTypingTarget(e.target)) return
  for (const { handler } of [...app]) {
    if (handler(e)) return
  }
}

let installed = false
function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('keydown', dispatchCapture, true)
  window.addEventListener('keydown', dispatchBubble)
}

export interface KeyHandlerOptions {
  /** Run ahead of app handlers, including for keys typed into fields. */
  overlay?: boolean
  /** Overlay that also blocks every handler below it. */
  modal?: boolean
  enabled?: boolean
}

/** Registers `handler` while mounted (and enabled); always calls the latest closure. */
export function registerKeyHandler(handler: KeyHandler, { overlay = false, modal = false }: KeyHandlerOptions = {}) {
  install()
  const entry: Entry = { handler, modal }
  const list = overlay || modal ? overlays : app
  list.push(entry)
  return () => {
    const i = list.indexOf(entry)
    if (i >= 0) list.splice(i, 1)
  }
}

export function useKeyHandler(handler: KeyHandler, options: KeyHandlerOptions = {}) {
  const { overlay = false, modal = false, enabled = true } = options
  const ref = useRef(handler)
  useEffect(() => {
    ref.current = handler
  })
  useEffect(() => {
    if (!enabled) return
    return registerKeyHandler((e) => ref.current(e), { overlay, modal })
  }, [enabled, overlay, modal])
}
