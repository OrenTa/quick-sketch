import { getStroke } from 'perfect-freehand'
import type { StrokeItem } from './types'

/** Tuned for mouse/trackpad: no hardware pressure, so simulate it from velocity. */
function strokeOptions(size: number, complete: boolean) {
  return {
    size,
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: true,
    last: complete,
  }
}

/** Highlighter: even width (no pressure), extra smoothing, flat chisel-like ends. */
function highlightOptions(size: number, complete: boolean) {
  return {
    size,
    thinning: 0,
    smoothing: 0.6,
    streamline: 0.5,
    simulatePressure: false,
    start: { cap: false },
    end: { cap: false },
    last: complete,
  }
}

/** Marker width for a highlighter drawn with toolbar brush size `brush` (2 → 16 … 24 → 60). */
export function highlightWidth(brush: number): number {
  return brush * 2 + 12
}

/** How see-through highlighter ink is (drawn with multiply, so dark ink under it stays dark). */
export const HIGHLIGHT_ALPHA = 0.55

const avg = (a: number, b: number) => (a + b) / 2

/** Convert a perfect-freehand outline polygon to a smooth SVG path (quadratic midpoints). */
export function outlineToSvgPath(outline: number[][]): string {
  const len = outline.length
  if (len < 4) return ''
  let a = outline[0]
  let b = outline[1]
  const c = outline[2]
  let d = `M${a[0].toFixed(2)},${a[1].toFixed(2)} Q${b[0].toFixed(2)},${b[1].toFixed(2)} ${avg(b[0], c[0]).toFixed(2)},${avg(b[1], c[1]).toFixed(2)} T`
  for (let i = 2; i < len - 1; i++) {
    a = outline[i]
    b = outline[i + 1]
    d += `${avg(a[0], b[0]).toFixed(2)},${avg(a[1], b[1]).toFixed(2)} `
  }
  return d + 'Z'
}

export function strokeSvgPath(stroke: StrokeItem, complete: boolean): string {
  const pts = stroke.points.map(([x, y]) => [x, y])
  return outlineToSvgPath(getStroke(pts, (stroke.highlight ? highlightOptions : strokeOptions)(stroke.size, complete)))
}

/** Build a fillable Path2D for a stroke. Falls back to a dot for single clicks. */
export function buildStrokePath(stroke: StrokeItem, complete: boolean): Path2D {
  const d = strokeSvgPath(stroke, complete)
  if (d) return new Path2D(d)
  const path = new Path2D()
  const [x, y] = stroke.points[0] ?? [0, 0]
  path.arc(x, y, stroke.size / 2, 0, Math.PI * 2)
  return path
}
