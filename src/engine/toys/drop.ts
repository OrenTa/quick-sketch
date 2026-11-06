import type { Segment } from './physics'

/**
 * "Drop everything": items fall straight down (no rotation, no sliding) until they touch
 * something below them or the floor, and stack on each other.
 *
 * Each item is described by its outline as capsules (line segments with a thickness — the
 * same colliders the bouncy balls use), so contact is exact: a circle over a box stops where
 * the curve meets the edge, not where their bounding boxes meet. Rectangles and ellipses are
 * hollow, so something inside one falls to its bottom edge.
 *
 * Pure math only; the Engine animates and commits the result.
 */

export interface DropItem {
  id: string
  segs: Segment[]
}

interface Body {
  ids: string[]
  segs: Segment[]
  minX: number
  maxX: number
  /** Lowest point (largest y), including thickness. */
  bottom: number
}

/**
 * How far segment `a` can move straight down before it touches segment `b`
 * (0 if they already touch, Infinity if never).
 *
 * a moved down by d touches b ⇔ the point (0, d) is within R = a.thick + b.thick of the
 * parallelogram P = { pb − pa }. P rounded by R is convex, so the first touch is where the
 * downward ray from the origin first enters it: either inside P already, or the nearest hit
 * on one of P's four edges as capsules of radius R.
 */
export function segmentDropDistance(a: Segment, b: Segment): number {
  const R = a.thick + b.thick
  // Vertices of P, in order around it.
  const v00x = b.ax - a.ax, v00y = b.ay - a.ay
  const v01x = b.ax - a.bx, v01y = b.ay - a.by
  const v11x = b.bx - a.bx, v11y = b.by - a.by
  const v10x = b.bx - a.ax, v10y = b.by - a.ay
  if (insideParallelogram(v00x, v00y, b.bx - b.ax, b.by - b.ay, a.ax - a.bx, a.ay - a.by)) return 0
  return Math.min(
    rayDownToCapsule(v00x, v00y, v01x, v01y, R),
    rayDownToCapsule(v01x, v01y, v11x, v11y, R),
    rayDownToCapsule(v11x, v11y, v10x, v10y, R),
    rayDownToCapsule(v10x, v10y, v00x, v00y, R),
  )
}

/** Is the origin inside { o + s·u + t·w : s, t ∈ [0, 1] }? (False when degenerate — edges cover that.) */
function insideParallelogram(ox: number, oy: number, ux: number, uy: number, wx: number, wy: number): boolean {
  const det = ux * wy - uy * wx
  if (Math.abs(det) < 1e-9) return false
  // Solve s·u + t·w = −o
  const s = (-ox * wy + oy * wx) / det
  const t = (-ux * oy + uy * ox) / det
  return s >= 0 && s <= 1 && t >= 0 && t <= 1
}

/** Smallest t ≥ 0 with (0, t) within R of segment p→q; 0 if the origin already is; Infinity if never. */
function rayDownToCapsule(px: number, py: number, qx: number, qy: number, R: number): number {
  if (distSq(0, 0, px, py, qx, qy) <= R * R + 1e-9) return 0
  let best = Infinity
  // End caps.
  for (const [cx, cy] of [
    [px, py],
    [qx, qy],
  ]) {
    if (Math.abs(cx) <= R) {
      const t = cy - Math.sqrt(R * R - cx * cx)
      if (t >= 0 && t < best) best = t
    }
  }
  // The two sides, offset by R along the normal.
  const dx = qx - px
  const dy = qy - py
  const len = Math.hypot(dx, dy)
  if (len > 1e-9) {
    const nx = (-dy / len) * R
    const ny = (dx / len) * R
    for (const k of [1, -1]) {
      const ax = px + nx * k, ay = py + ny * k
      const bx = qx + nx * k, by = qy + ny * k
      if (Math.abs(bx - ax) < 1e-12) continue
      const s = (0 - ax) / (bx - ax)
      if (s < 0 || s > 1) continue
      const t = ay + s * (by - ay)
      if (t >= 0 && t < best) best = t
    }
  }
  return best
}

function distSq(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l = dx * dx + dy * dy
  const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0
  const cx = ax + t * dx - x
  const cy = ay + t * dy - y
  return cx * cx + cy * cy
}

function segmentsTouch(a: Segment, b: Segment, tol: number): boolean {
  const r = a.thick + b.thick + tol
  // Two segments are within r if they cross, or an endpoint of one is within r of the other.
  if (
    distSq(a.ax, a.ay, b.ax, b.ay, b.bx, b.by) <= r * r ||
    distSq(a.bx, a.by, b.ax, b.ay, b.bx, b.by) <= r * r ||
    distSq(b.ax, b.ay, a.ax, a.ay, a.bx, a.by) <= r * r ||
    distSq(b.bx, b.by, a.ax, a.ay, a.bx, a.by) <= r * r
  ) {
    return true
  }
  const d1 = cross(b.ax, b.ay, b.bx, b.by, a.ax, a.ay)
  const d2 = cross(b.ax, b.ay, b.bx, b.by, a.bx, a.by)
  const d3 = cross(a.ax, a.ay, a.bx, a.by, b.ax, b.ay)
  const d4 = cross(a.ax, a.ay, a.bx, a.by, b.bx, b.by)
  return d1 * d2 < 0 && d3 * d4 < 0
}

function cross(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
}

function xRange(segs: Segment[]): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const s of segs) {
    lo = Math.min(lo, s.ax - s.thick, s.bx - s.thick)
    hi = Math.max(hi, s.ax + s.thick, s.bx + s.thick)
  }
  return [lo, hi]
}

function yRange(segs: Segment[]): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const s of segs) {
    lo = Math.min(lo, s.ay - s.thick, s.by - s.thick)
    hi = Math.max(hi, s.ay + s.thick, s.by + s.thick)
  }
  return [lo, hi]
}

/**
 * Group items that already touch (e.g. the strokes of a stick figure, or a ball drawn
 * resting on a box): each group falls as one piece.
 */
export function clusterTouching(items: DropItem[], tol: number): string[][] {
  const parent = items.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const boxes = items.map((it) => [...xRange(it.segs), ...yRange(it.segs)])
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      if (a[0] > b[1] + tol || b[0] > a[1] + tol || a[2] > b[3] + tol || b[2] > a[3] + tol) continue
      if (find(i) === find(j)) continue
      if (items[i].segs.some((s) => items[j].segs.some((t) => segmentsTouch(s, t, tol)))) parent[find(i)] = find(j)
    }
  }
  const groups = new Map<number, string[]>()
  items.forEach((it, i) => {
    const root = find(i)
    groups.set(root, [...(groups.get(root) ?? []), it.id])
  })
  return [...groups.values()]
}

/** How far a set of segments can fall before touching `others` (shifted down by `othersDy`). */
function contactDistance(segs: Segment[], dy: number, others: Segment[], othersDy: number): number {
  let best = Infinity
  for (const s of segs) {
    const a = { ...s, ay: s.ay + dy, by: s.by + dy }
    const aLo = Math.min(a.ax, a.bx) - a.thick
    const aHi = Math.max(a.ax, a.bx) + a.thick
    const aTop = Math.min(a.ay, a.by) - a.thick
    for (const t of others) {
      const tLo = Math.min(t.ax, t.bx) - t.thick
      const tHi = Math.max(t.ax, t.bx) + t.thick
      if (tHi < aLo || tLo > aHi) continue // no horizontal overlap: can never touch falling straight down
      if (Math.max(t.ay, t.by) + othersDy + t.thick < aTop) continue // entirely above
      const d = segmentDropDistance(a, { ...t, ay: t.ay + othersDy, by: t.by + othersDy })
      if (d < best) best = d
      if (best === 0) return 0
    }
  }
  return best
}

/**
 * Plan the drop: how far each moving item falls (by id). `fixed` segments don't move
 * (items outside the view or not selected); `floorY` is the ground. Items that already
 * touch fall together. Settles lowest-first, repeating until nothing moves, so piles form.
 */
export function planDrop(movers: DropItem[], fixed: Segment[], floorY: number, tol: number): Map<string, number> {
  const byId = new Map(movers.map((m) => [m.id, m]))
  const bodies: Body[] = clusterTouching(movers, tol).map((ids) => {
    const segs = ids.flatMap((id) => byId.get(id)!.segs)
    const [minX, maxX] = xRange(segs)
    return { ids, segs, minX, maxX, bottom: yRange(segs)[1] }
  })
  const offset = bodies.map(() => 0)
  const eps = tol * 0.05
  for (let pass = 0; pass < 50; pass++) {
    let moved = false
    const order = bodies.map((_, i) => i).sort((i, j) => bodies[j].bottom + offset[j] - (bodies[i].bottom + offset[i]))
    for (const i of order) {
      const b = bodies[i]
      if (!b.segs.length) continue
      let d = floorY - (b.bottom + offset[i])
      if (d <= eps) continue
      d = Math.min(d, contactDistance(b.segs, offset[i], fixed, 0))
      for (let j = 0; j < bodies.length && d > eps; j++) {
        const o = bodies[j]
        if (j === i || o.maxX < b.minX || o.minX > b.maxX) continue
        d = Math.min(d, contactDistance(b.segs, offset[i], o.segs, offset[j]))
      }
      if (d > eps && Number.isFinite(d)) {
        offset[i] += d
        moved = true
      }
    }
    if (!moved) break
  }
  const out = new Map<string, number>()
  bodies.forEach((b, i) => {
    for (const id of b.ids) out.set(id, offset[i])
  })
  return out
}
