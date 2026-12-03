import { curveGeometry } from './curves'
import type { FillableItem, SceneItem, StrokeItem } from './types'

/**
 * Filling closed shapes with color (the paint-bucket tool).
 *
 * An item's fillable interior is described as polygons in world units, filled with the
 * even-odd rule (so self-crossing curves like roses get their classic alternating pattern).
 * Fillable: rectangles, ellipses, flowchart boxes, math curves, and pen strokes whose start
 * and end meet. Pure math (no canvas), so it is unit-testable and usable for hit tests.
 */

type Pt = [number, number]

interface FillShape {
  polys: Pt[][]
  minX: number
  minY: number
  maxX: number
  maxY: number
}

const cache = new WeakMap<SceneItem, FillShape | null>()

/** A pen stroke counts as closed when its ends nearly meet, relative to its size. */
export function isClosedStroke(item: StrokeItem): boolean {
  const pts = item.points
  if (pts.length < 6) return false
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const diag = Math.hypot(maxX - minX, maxY - minY)
  const [sx, sy] = pts[0]
  const [ex, ey] = pts[pts.length - 1]
  if (diag <= item.size * 2) return false
  // Ends nearly meet, or the line crosses itself (a loop that overshoots its start).
  return Math.hypot(ex - sx, ey - sy) <= Math.max(item.size * 3, diag * 0.3) || selfCrosses(pts)
}

function selfCrosses(pts: readonly (readonly number[])[]): boolean {
  // Sample down long strokes; crossing detection doesn't need every point.
  const step = Math.max(1, Math.floor(pts.length / 200))
  const p: Pt[] = []
  for (let i = 0; i < pts.length; i += step) p.push([pts[i][0], pts[i][1]])
  for (let i = 0; i + 1 < p.length; i++) {
    for (let j = i + 2; j + 1 < p.length; j++) {
      if (segmentsCross(p[i], p[i + 1], p[j], p[j + 1])) return true
    }
  }
  return false
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}

function polygons(item: SceneItem): Pt[][] | null {
  switch (item.type) {
    case 'shape': {
      const x = Math.min(item.x1, item.x2)
      const y = Math.min(item.y1, item.y2)
      const w = Math.abs(item.x2 - item.x1)
      const h = Math.abs(item.y2 - item.y1)
      if (item.shape === 'rect') return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]
      if (item.shape === 'ellipse') {
        const pts: Pt[] = []
        for (let i = 0; i < 96; i++) {
          const a = (i / 96) * Math.PI * 2
          pts.push([x + w / 2 + (w / 2) * Math.cos(a), y + h / 2 + (h / 2) * Math.sin(a)])
        }
        return [pts]
      }
      return null
    }
    case 'stroke':
      // Highlighter marks are see-through color, never filled.
      return !item.highlight && isClosedStroke(item) ? [item.points.map(([x, y]): Pt => [x, y])] : null
    case 'curve': {
      const out: Pt[][] = []
      let cur: Pt[] = []
      for (const [nx, ny] of curveGeometry(item.family, item.params).points) {
        if (Number.isNaN(nx)) {
          if (cur.length > 2) out.push(cur)
          cur = []
          continue
        }
        cur.push([item.cx + nx * item.rx, item.cy + ny * item.ry])
      }
      if (cur.length > 2) out.push(cur)
      return out.length ? out : null
    }
    case 'node': {
      const { x, y, width: w, height: h } = item
      if (item.shape === 'decision') return [[[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]]]
      return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]
    }
    default:
      return null
  }
}

/** The item's fillable interior, or null if it can't be filled (lines, arrows, open strokes, text…). */
export function fillShape(item: SceneItem): FillShape | null {
  if (cache.has(item)) return cache.get(item)!
  const polys = polygons(item)
  let shape: FillShape | null = null
  if (polys) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const poly of polys) {
      for (const [x, y] of poly) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
      }
    }
    shape = { polys, minX, minY, maxX, maxY }
  }
  cache.set(item, shape)
  return shape
}

function isFillable(item: SceneItem): item is FillableItem {
  return item.type === 'stroke' || item.type === 'shape' || item.type === 'curve' || item.type === 'node'
}

export function canFill(item: SceneItem): boolean {
  return fillShape(item) !== null
}

/** Is (x, y) inside the item's fillable interior (even-odd rule)? */
export function fillContains(item: SceneItem, x: number, y: number): boolean {
  const s = fillShape(item)
  if (!s || x < s.minX || x > s.maxX || y < s.minY || y > s.maxY) return false
  let inside = false
  for (const poly of s.polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]
      const [xj, yj] = poly[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

/** The item a bucket click at (x, y) fills: the smallest one whose interior contains the point. */
export function fillTargetAt(items: readonly SceneItem[], x: number, y: number): FillableItem | null {
  let best: FillableItem | null = null
  let bestArea = Infinity
  for (const item of items) {
    if (!isFillable(item) || !fillContains(item, x, y)) continue
    const s = fillShape(item)!
    const area = (s.maxX - s.minX) * (s.maxY - s.minY)
    if (area <= bestArea) {
      best = item
      bestArea = area
    }
  }
  return best
}
