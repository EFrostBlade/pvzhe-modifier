import { describe, expect, it } from 'vitest'
import {
  buildPlacementGrid,
  buildPlacementLines,
  clampPlacementCoordinate
} from '../placementCoordinates'

describe('placement coordinates', () => {
  it('builds one-based grid coordinates required by the mod API', () => {
    const cells = buildPlacementGrid(9, 6)
    expect(cells).toHaveLength(54)
    expect(cells[0]).toEqual({ x: 1, y: 1 })
    expect(cells[8]).toEqual({ x: 9, y: 1 })
    expect(cells[53]).toEqual({ x: 9, y: 6 })
    expect(cells.some(cell => cell.x === 0 || cell.y === 0)).toBe(false)
  })

  it('builds one-based zombie lines and clamps manual values', () => {
    expect(buildPlacementLines(6)).toEqual([1, 2, 3, 4, 5, 6])
    expect(clampPlacementCoordinate(0, 3, 9)).toBe(1)
    expect(clampPlacementCoordinate(12, 3, 9)).toBe(9)
    expect(clampPlacementCoordinate(Number.NaN, 3, 9)).toBe(3)
  })
})
