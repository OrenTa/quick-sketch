import type { Rect } from './types'

export type AlignEdge = 'left' | 'right' | 'top' | 'bottom'

/**
 * How far to move each item so they all line up on one edge of the group:
 * left/top use the outermost (smallest) edge, right/bottom the largest — the same as
 * Figma, Keynote and PowerPoint. Returns one [dx, dy] per rect, in the same order.
 */
export function alignOffsets(rects: readonly Rect[], edge: AlignEdge): [number, number][] {
  if (rects.length === 0) return []
  switch (edge) {
    case 'left': {
      const x = Math.min(...rects.map((r) => r.minX))
      return rects.map((r) => [x - r.minX, 0])
    }
    case 'right': {
      const x = Math.max(...rects.map((r) => r.maxX))
      return rects.map((r) => [x - r.maxX, 0])
    }
    case 'top': {
      const y = Math.min(...rects.map((r) => r.minY))
      return rects.map((r) => [0, y - r.minY])
    }
    case 'bottom': {
      const y = Math.max(...rects.map((r) => r.maxY))
      return rects.map((r) => [0, y - r.maxY])
    }
  }
}
