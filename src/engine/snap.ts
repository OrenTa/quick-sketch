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
