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
  return { dx, dy, guides: guideLines(m, others, bx !== null, by !== null) }
}

// ---- page grid -----------------------------------------------------------------

/** The page's dots as a magnet: dots every `step`, pulling from up to `reach` away (world units). */
export interface GridPull {
  step: number
  reach: number
}

/** The nearest grid line to `v`, or null when it's out of reach. */
function onGrid(v: number, grid: GridPull): number | null {
  const g = Math.round(v / grid.step) * grid.step
  return Math.abs(g - v) <= grid.reach ? g : null
}

export interface CornerSnap {
  point: [number, number]
  /** Lined up with another item (not just the grid) on at least one axis. */
  aligned: boolean
  guides: GuideLine[]
}

/**
 * Where the first corner of a new rectangle goes: in line with another rect's edge / center when
 * one is within `threshold`, otherwise onto the page grid. x and y snap independently.
 */
export function snapCorner(x: number, y: number, others: readonly Rect[], threshold: number, grid: GridPull): CornerSnap {
  const bx = bestShift([x], others.flatMap(xs), threshold)
  const by = bestShift([y], others.flatMap(ys), threshold)
  const px = bx !== null ? x + bx : (onGrid(x, grid) ?? x)
  const py = by !== null ? y + by : (onGrid(y, grid) ?? y)
  const eps = Math.max(EPS, threshold * 1e-6)
  return {
    point: [px, py],
    aligned: bx !== null || by !== null,
    guides: guideLines({ minX: px, maxX: px, minY: py, maxY: py }, others, bx !== null, by !== null, eps),
  }
}

// ---- drawing / resizing --------------------------------------------------------

/**
 * How one axis of a rect changes with a drag parameter t (a drawn extent, a scale…):
 * each edge is `value + rate * t`. Linear, so every snap target can be solved for t exactly.
 */
export interface AxisMotion {
  lo: [value: number, rate: number]
  hi: [value: number, rate: number]
}

/** "This rect's width (axis x) or height (axis y) matches another one": drawn as a small dimension line. */
export interface SizeMark {
  axis: 'x' | 'y'
  rect: Rect
}

export interface SizeSnap {
  tx: number
  ty: number
  guides: GuideLine[]
  sizes: SizeMark[]
}

/** An axis anchored at `a` that grows by t toward `dir` (±1), with `pad` added outside (stroke width). */
export function axisFromAnchor(a: number, dir: number, pad: number): AxisMotion {
  return dir >= 0 ? { lo: [a - pad, 0], hi: [a + pad, 1] } : { lo: [a - pad, -1], hi: [a + pad, 0] }
}

const at = ([v, k]: [number, number], t: number) => v + k * t
const lo = (m: AxisMotion, t: number) => at(m.lo, t)
const hi = (m: AxisMotion, t: number) => at(m.hi, t)

/**
 * The t (> tMin) closest to `t` that puts an edge, the center or the size of this axis on a target,
 * if the dragged corner would jump at most `threshold` to get there. (Measured on the corner, not the
 * edge: an edge that barely moves with t — the anchored side when resizing a stroked shape — would
 * otherwise need a huge t to reach a nearby line.)
 */
function snapAxis(
  m: AxisMotion,
  t: number,
  lines: readonly number[],
  sizes: readonly number[],
  threshold: number,
  tMin: number,
): { t: number; dist: number } | null {
  let best: { t: number; dist: number } | null = null
  // How far the dragged corner moves per unit of t.
  const rate = Math.max(Math.abs(m.lo[1]), Math.abs(m.hi[1]))
  const consider = ([v, k]: [number, number], targets: readonly number[]) => {
    if (Math.abs(k) < EPS) return
    for (const target of targets) {
      const tc = (target - v) / k
      const dist = Math.abs(tc - t) * rate
      if (dist > threshold || (best && dist >= best.dist)) continue
      if (tc > tMin) best = { t: tc, dist }
    }
  }
  // Lines first, so an exact tie keeps the edge alignment.
  consider(m.lo, lines)
  consider(m.hi, lines)
  consider([(m.lo[0] + m.hi[0]) / 2, (m.lo[1] + m.hi[1]) / 2], lines)
  consider([m.hi[0] - m.lo[0], m.hi[1] - m.lo[1]], sizes)
  return best
}

/** The t that puts the dragged edge of this axis on the nearest grid line (never an empty size). */
function gridAxis(m: AxisMotion, t: number, grid: GridPull, tMin: number): { t: number; dist: number } | null {
  const [v, k] = Math.abs(m.hi[1]) >= Math.abs(m.lo[1]) ? m.hi : m.lo
  if (Math.abs(k) < EPS) return null
  const g = onGrid(v + k * t, grid)
  if (g === null) return null
  const tc = (g - v) / k
  return tc > tMin + EPS ? { t: tc, dist: Math.abs(tc - t) * Math.abs(k) } : null
}

/** Guide lines for every edge/center of `m` that sits exactly on one of `others`, on the axes asked for. */
function guideLines(m: Rect, others: readonly Rect[], onX: boolean, onY: boolean, eps = EPS): GuideLine[] {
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
    if (onX) for (const a of xs(m)) for (const b of xs(o)) if (Math.abs(a - b) < eps) add('x', a, m.minY, m.maxY, o.minY, o.maxY)
    if (onY) for (const a of ys(m)) for (const b of ys(o)) if (Math.abs(a - b) < eps) add('y', a, m.minX, m.maxX, o.minX, o.maxX)
  }
  return [...lines.values()]
}

/** The nearest of `others` (by center distance) whose width/height equals the rect's: shown as a size match. */
function sizeMarks(m: Rect, others: readonly Rect[], axis: 'x' | 'y', eps: number): SizeMark[] {
  const size = (r: Rect) => (axis === 'x' ? r.maxX - r.minX : r.maxY - r.minY)
  const cx = (r: Rect) => (r.minX + r.maxX) / 2
  const cy = (r: Rect) => (r.minY + r.maxY) / 2
  let best: Rect | null = null
  let bestD = Infinity
  for (const o of others) {
    if (Math.abs(size(o) - size(m)) >= eps) continue
    const d = Math.hypot(cx(o) - cx(m), cy(o) - cy(m))
    if (d < bestD) [best, bestD] = [o, d]
  }
  return best ? [{ axis, rect: m }, { axis, rect: best }] : []
}

/**
 * "Glue" for drawing and resizing: nudges the drag parameters (tx, ty) so an edge or the center
 * of the growing rect lines up with another rect's edge/center, or its width/height matches
 * another rect's, whichever is nearest (within `threshold` world units). Axes snap on their own,
 * unless `uniform` (tx = ty, kept in proportion): then the single closest snap of either axis wins.
 * With `grid`, whatever doesn't line up with another rect goes onto the page grid instead.
 */
export function snapResize(
  motion: { x: AxisMotion; y: AxisMotion },
  tx: number,
  ty: number,
  others: readonly Rect[],
  threshold: number,
  opts: { uniform?: boolean; tMin?: number; grid?: GridPull } = {},
): SizeSnap {
  const tMin = opts.tMin ?? 0
  const lineX = others.flatMap(xs)
  const lineY = others.flatMap(ys)
  const widths = others.map((o) => o.maxX - o.minX)
  const heights = others.map((o) => o.maxY - o.minY)
  let sx = snapAxis(motion.x, tx, lineX, widths, threshold, tMin)
  let sy = snapAxis(motion.y, ty, lineY, heights, threshold, tMin)
  // Guides and size marks are for matches with other items only, not for the grid.
  const useGrid = opts.grid && (opts.uniform ? !sx && !sy : true)
  const gx = useGrid && !sx ? gridAxis(motion.x, tx, opts.grid!, tMin) : null
  const gy = useGrid && !sy ? gridAxis(motion.y, ty, opts.grid!, tMin) : null
  if (opts.uniform) {
    if (sx && sy) {
      if (sx.dist <= sy.dist) sy = null
      else sx = null
    }
    const g = gx && gy ? (gx.dist <= gy.dist ? gx : gy) : (gx ?? gy)
    const t = sx?.t ?? sy?.t ?? g?.t ?? tx
    tx = ty = t
  } else {
    tx = sx?.t ?? gx?.t ?? tx
    ty = sy?.t ?? gy?.t ?? ty
  }
  const m: Rect = { minX: lo(motion.x, tx), maxX: hi(motion.x, tx), minY: lo(motion.y, ty), maxY: hi(motion.y, ty) }
  const eps = Math.max(EPS, threshold * 1e-6)
  return {
    tx,
    ty,
    guides: guideLines(m, others, !!sx, !!sy, eps),
    sizes: [...(sx ? sizeMarks(m, others, 'x', eps) : []), ...(sy ? sizeMarks(m, others, 'y', eps) : [])],
  }
}
