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
  return outlineToSvgPath(getStroke(pts, strokeOptions(stroke.size, complete)))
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
