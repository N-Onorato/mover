import { describe, expect, it } from 'vitest'
import { pointInFurniture } from './geometry'

describe('pointInFurniture', () => {
  const f = { x: 0, y: 0, width: 40, depth: 20, rotation: 0, cornerRadius: 1 }
  it('follows the oval at full rounding', () => {
    expect(pointInFurniture({ x: 20, y: 10 }, f)).toBe(true)
    expect(pointInFurniture({ x: 1, y: 1 }, f)).toBe(false)
    expect(pointInFurniture({ x: 1, y: 1 }, { ...f, cornerRadius: 0 })).toBe(true)
  })
})
