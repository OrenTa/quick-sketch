import { sidePoint, SIDES } from './flow'
import { shapeSegments } from './geometry'
import { shapeLinePoints } from './lineRoute'
import { itemColliders } from './toys/physics'
import type { SceneItem } from './types'

/**
 * Snapping for line / arrow ends (pure — no DOM): pull a point onto a nearby "key point"
 * (box side middles, corners, line ends and middles) or, failing that, onto the nearest
 * point of an outline, so lines meet boxes and each other exactly.
 */

type Pt = [number, number]
type Seg = [ax: number, ay: number, bx: number, by: number]

export interface SnapResult {
  point: Pt
  /** 'key' = a special point (corner, side middle, line end); 'edge' = somewhere along an outline. */
  kind: 'key' | 'edge'
  /** The item snapped to. */
  itemId: string
}

/** Key points reach a bit further than plain edges, so the nice spots win. */
const KEY_REACH = 1.3

function rectKeyPoints(x: number, y: number, w: number, h: number): Pt[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x + w / 2, y],
    [x + w, y + h / 2],
    [x + w / 2, y + h],
    [x, y + h / 2],
  ]
}

function rectSegments(x: number, y: number, w: number, h: number): Seg[] {
  return [
    [x, y, x + w, y],
    [x + w, y, x + w, y + h],
    [x + w, y + h, x, y + h],
    [x, y + h, x, y],
  ]
}

function polySegs(pts: readonly Pt[]): Seg[] {
  const out: Seg[] = []
  for (let i = 1; i < pts.length; i++) out.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]])
  return out
}

/** Key points and outline of the items lines can attach to; null for items that aren't snap targets. */
export function snapTargets(item: SceneItem): { keys: Pt[]; segs: Seg[] } | null {
  switch (item.type) {
    case 'node':
      return {
        keys: [
          ...SIDES.map((s) => sidePoint(item, s)),
          ...(item.shape === 'decision' ? [] : rectKeyPoints(item.x, item.y, item.width, item.height).slice(0, 4)),
        ],
        segs: itemColliders(item).map((c): Seg => [c.ax, c.ay, c.bx, c.by]),
      }
    case 'icon':
    case 'image':
    case 'text':
      return {
        keys: rectKeyPoints(item.x, item.y, item.width, item.height),
        segs: rectSegments(item.x, item.y, item.width, item.height),
      }
    case 'shape': {
      const { x1, y1, x2, y2 } = item
      if (item.shape === 'line' || item.shape === 'arrow') {
        const pts = shapeLinePoints(item)
        return { keys: [[x1, y1], [x2, y2], polyMid(pts)], segs: polySegs(pts) }
      }
      const x = Math.min(x1, x2)
      const y = Math.min(y1, y2)
      const w = Math.abs(x2 - x1)
      const h = Math.abs(y2 - y1)
      if (item.shape === 'rect') return { keys: rectKeyPoints(x, y, w, h), segs: shapeSegments(item) }
      return {
        keys: [
          [x + w / 2, y],
          [x + w, y + h / 2],
          [x + w / 2, y + h],
          [x, y + h / 2],
        ],
        segs: shapeSegments(item),
      }
    }
    case 'connector': {
      const pts = item.points
      if (pts.length < 2) return null
      const mid = polyMid(pts)
      return { keys: [pts[0], pts[pts.length - 1], mid], segs: polySegs(pts) }
    }
    default:
      return null // freehand strokes and curves: too wobbly to attach to
  }
}

function polyMid(pts: readonly Pt[]): Pt {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (acc + seg >= total / 2 && seg > 0) {
      const t = (total / 2 - acc) / seg
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    }
    acc += seg
  }
  return pts[0]
}

export function nearestOnSegment(px: number, py: number, [ax, ay, bx, by]: Seg): Pt {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  return [ax + dx * t, ay + dy * t]
}

/**
 * The snap for point `p` within `radius` (world units): the closest key point if one is in
 * reach, otherwise the closest point on any outline. `exclude` skips items (e.g. the line being drawn).
 */
export function snapPoint(items: readonly SceneItem[], p: Pt, radius: number, exclude?: ReadonlySet<string>): SnapResult | null {
  let bestKey: SnapResult | null = null
  let bestKeyD = radius * KEY_REACH
  let bestEdge: SnapResult | null = null
  let bestEdgeD = radius
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (exclude?.has(item.id)) continue
    const t = snapTargets(item)
    if (!t) continue
    for (const k of t.keys) {
      const d = Math.hypot(k[0] - p[0], k[1] - p[1])
      if (d <= bestKeyD) {
        bestKeyD = d
        bestKey = { point: [k[0], k[1]], kind: 'key', itemId: item.id }
      }
    }
    for (const seg of t.segs) {
      const q = nearestOnSegment(p[0], p[1], seg)
      const d = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (d <= bestEdgeD) {
        bestEdgeD = d
        bestEdge = { point: q, kind: 'edge', itemId: item.id }
      }
    }
  }
  return bestKey ?? bestEdge
}

/**
 * Which way the outline faces where a line end touches it: the unit normal of the nearest outline
 * at `p`, pointing out of a closed shape, or for an open line toward `toward` (the other end).
 * At a corner the two sides' normals are averaged (a diagonal). Null when `p` touches nothing
 * within `tol`.
 */
export function surfaceNormal(
  items: readonly SceneItem[],
  p: Pt,
  toward: Pt,
  tol: number,
  exclude?: ReadonlySet<string>,
): Pt | null {
  const near: { d: number; n: Pt }[] = []
  for (const item of items) {
    if (exclude?.has(item.id)) continue
    const t = snapTargets(item)
    if (!t) continue
    // Closed outlines (boxes, circles, icons…) face outward, so a line always meets them from
    // outside; open lines face whichever way the other end lies.
    const open = item.type === 'connector' || (item.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow'))
    const center = open ? null : segsCenter(t.segs)
    for (const seg of t.segs) {
      const [ax, ay, bx, by] = seg
      const len = Math.hypot(bx - ax, by - ay)
      if (len < 1e-9) continue
      const q = nearestOnSegment(p[0], p[1], seg)
      const d = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (d > tol) continue
      let n: Pt = [-(by - ay) / len, (bx - ax) / len]
      const [fx, fy] = center ? [q[0] - center[0], q[1] - center[1]] : [toward[0] - p[0], toward[1] - p[1]]
      if (n[0] * fx + n[1] * fy < 0) n = [-n[0], -n[1]]
      near.push({ d, n })
    }
  }
  if (!near.length) return null
  const best = Math.min(...near.map((s) => s.d))
  let nx = 0
  let ny = 0
  const seen: Pt[] = []
  for (const s of near) {
    if (s.d > best + tol * 0.25) continue
    // The same side can come from several segments (e.g. ellipse polygon): count each direction once.
    if (seen.some((m) => Math.abs(m[0] - s.n[0]) < 1e-3 && Math.abs(m[1] - s.n[1]) < 1e-3)) continue
    seen.push(s.n)
    nx += s.n[0]
    ny += s.n[1]
  }
  const len = Math.hypot(nx, ny)
  return len < 1e-6 ? null : [nx / len, ny / len]
}

/** Middle of the bounding box of some segments. */
function segsCenter(segs: readonly Seg[]): Pt {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [ax, ay, bx, by] of segs) {
    minX = Math.min(minX, ax, bx)
    maxX = Math.max(maxX, ax, bx)
    minY = Math.min(minY, ay, by)
    maxY = Math.max(maxY, ay, by)
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2]
}
