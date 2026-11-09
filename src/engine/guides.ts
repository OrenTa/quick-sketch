import type { Rect } from './types'

/** An alignment guide: a line at `pos` (x for a vertical line, y for a horizontal one) from `from` to `to`. */
export interface GuideLine {
  axis: 'x' | 'y'
  pos: number
  from: number
  to: number
}

export interface MoveSnap {
  /** Extra shift to add to the move so the item lands exactly on the alignment. */
  dx: number
  dy: number
  guides: GuideLine[]
}

const EPS = 1e-6

const xs = (r: Rect) => [r.minX, (r.minX + r.maxX) / 2, r.maxX]
const ys = (r: Rect) => [r.minY, (r.minY + r.maxY) / 2, r.maxY]

/** Smallest signed shift (|shift| <= threshold) that lines any of `mine` up with any of `theirs`. */
function bestShift(mine: number[], theirs: number[], threshold: number): number | null {
  let best: number | null = null
  for (const a of mine) {
    for (const b of theirs) {
      const d = b - a
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d
    }
  }
  return best
}

/**
 * "Glue" for moving things: finds the small shift that lines the moving rect's edges / center
 * up with edges / centers of the other rects (like Figma or Keynote), and the guide lines
 * to show once it's there. `threshold` is in world units; x and y snap independently.
 */
export function snapMove(moving: Rect, others: readonly Rect[], threshold: number): MoveSnap {
  let dx = 0
  let dy = 0
  const bx = bestShift(xs(moving), others.flatMap(xs), threshold)
  const by = bestShift(ys(moving), others.flatMap(ys), threshold)
  if (bx !== null) dx = bx
  if (by !== null) dy = by

  const m: Rect = { minX: moving.minX + dx, maxX: moving.maxX + dx, minY: moving.minY + dy, maxY: moving.maxY + dy }
  const lines = new Map<string, GuideLine>()
  const add = (axis: 'x' | 'y', pos: number, a0: number, a1: number, b0: number, b1: number) => {
    const key = `${axis}:${Math.round(pos * 100)}`
    const from = Math.min(a0, b0)
    const to = Math.max(a1, b1)
    const old = lines.get(key)
    if (old) {
      old.from = Math.min(old.from, from)
      old.to = Math.max(old.to, to)
    } else lines.set(key, { axis, pos, from, to })
  }
  for (const o of others) {
    if (bx !== null) {
      for (const a of xs(m)) for (const b of xs(o)) if (Math.abs(a - b) < EPS) add('x', a, m.minY, m.maxY, o.minY, o.maxY)
    }
    if (by !== null) {
      for (const a of ys(m)) for (const b of ys(o)) if (Math.abs(a - b) < EPS) add('y', a, m.minX, m.maxX, o.minX, o.maxX)
    }
  }
  return { dx, dy, guides: [...lines.values()] }
}
