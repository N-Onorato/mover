import { describe, expect, it } from 'vitest'
import { pixelsPerUnitFor, viewCentering } from './scale'

describe('viewCentering', () => {
  it('centres small objects without zooming in', () => {
    const v = viewCentering([{ x: 10, y: 10 }, { x: 20, y: 30 }], { x: 0, y: 0, scale: 1 }, 800, 600)
    expect(v.scale).toBe(1)
    expect(v.x + 15 * pixelsPerUnitFor(1)).toBe(400)
    expect(v.y + 20 * pixelsPerUnitFor(1)).toBe(300)
  })

  it('zooms out to fit large objects', () => {
    const v = viewCentering([{ x: 0, y: 0 }, { x: 1000, y: 10 }], { x: 0, y: 0, scale: 1 }, 800, 600)
    expect(1000 * pixelsPerUnitFor(v.scale)).toBeCloseTo(640)
  })
})
