export interface PlacementCell {
  x: number
  y: number
}

export function buildPlacementGrid(columns = 9, rows = 6): PlacementCell[] {
  const safeColumns = Math.max(1, Math.trunc(columns))
  const safeRows = Math.max(1, Math.trunc(rows))
  return Array.from({ length: safeColumns * safeRows }, (_, index) => ({
    x: (index % safeColumns) + 1,
    y: Math.floor(index / safeColumns) + 1
  }))
}

export function buildPlacementLines(rows = 9): number[] {
  return Array.from({ length: Math.max(1, Math.trunc(rows)) }, (_, index) => index + 1)
}

export function clampPlacementCoordinate(value: number, fallback: number, max: number): number {
  const normalized = Number.isFinite(value) ? Math.trunc(value) : fallback
  return Math.max(1, Math.min(max, normalized))
}
