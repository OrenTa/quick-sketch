import { connectorCurve } from './lineRoute'
import { scaleBySize } from './sizeScale'
import type { ConnectorEnd, ConnectorItem, NodeItem, NodeShape, SceneItem, Side } from './types'

/**
 * Flowchart logic (pure — no DOM): connection points on boxes, right-angle routing,
 * re-routing connectors when boxes change, and word wrapping for box text.
 *
 * Connectors store their ends by reference ("box A, right side") plus a cached route
 * (`points`). Whenever a box changes, the engine re-routes the connectors attached to it
 * in the same undo step, so every other part of the app can treat a connector as a
 * plain polyline.
 */

export type Pt = [number, number]

export const SIDES: Side[] = ['top', 'right', 'bottom', 'left']
const DIR: Record<Side, Pt> = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] }
const OPPOSITE: Record<Side, Side> = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' }

/** How far an elbow connector runs straight out of a box before turning. */
const STUB = 20
export const NODE_PAD = 12

export const DEFAULT_NODE_SIZE: Record<NodeShape, { width: number; height: number }> = {
  process: { width: 160, height: 80 },
  decision: { width: 160, height: 110 },
  terminal: { width: 160, height: 64 },
  sticky: { width: 180, height: 180 },
}

/** Paper color of a sticky note with no fill set. */
export const STICKY_DEFAULT = '#ffec99'

/** Brush size (S/M/L) → box text size. */
export function nodeFontSize(size: number): number {
  return Math.round(scaleBySize(size, [[4, 14], [8, 18], [16, 26]], 10))
}

/** Brush size → border / connector line width. */
export function flowLineWidth(size: number): number {
  return Math.max(1, size / 4)
}

/** Unit vector pointing out of a box through this side. */
export function sideDir(side: Side): Pt {
  return DIR[side]
}

export function opposite(side: Side): Side {
  return OPPOSITE[side]
}

/** Midpoint of a box edge (for diamonds these are the corners; for pills, the flat or round ends). */
export function sidePoint(node: NodeItem, side: Side): Pt {
  const cx = node.x + node.width / 2
  const cy = node.y + node.height / 2
  switch (side) {
    case 'top':
      return [cx, node.y]
    case 'right':
      return [node.x + node.width, cy]
    case 'bottom':
      return [cx, node.y + node.height]
    case 'left':
      return [node.x, cy]
  }
}

/** The side whose connection point is closest to (x, y). */
export function nearestSide(node: NodeItem, x: number, y: number): Side {
  let best: Side = 'top'
  let bestD = Infinity
  for (const side of SIDES) {
    const [px, py] = sidePoint(node, side)
    const d = (px - x) ** 2 + (py - y) ** 2
    if (d < bestD) {
      bestD = d
      best = side
    }
  }
  return best
}

/**
 * Where an arrow dropped at `drop` should attach to a box, given the arrow's other end `from`:
 * the side nearest the drop point, skipping sides that face away from `from` (entering
 * through those would make the line cut across the box).
 */
export function bestSide(node: NodeItem, drop: Pt, from: Pt): Side {
  let best: Side = 'top'
  let bestScore = Infinity
  for (const side of SIDES) {
    const [px, py] = sidePoint(node, side)
    const [nx, ny] = DIR[side]
    const facesAway = nx * (from[0] - px) + ny * (from[1] - py) < -1e-6
    const score = Math.hypot(drop[0] - px, drop[1] - py) + (facesAway ? 1e6 : 0)
    if (score < bestScore) {
      bestScore = score
      best = side
    }
  }
  return best
}

/**
 * Keep a dragged arrow end on a straight line out of its origin: horizontal for a left/right
 * side, vertical for top/bottom. With no side (a free end), lock to whichever axis is closer.
 */
export function lockToAxis(origin: Pt, side: Side | null, p: Pt): Pt {
  const horizontal = side ? side === 'left' || side === 'right' : Math.abs(p[0] - origin[0]) >= Math.abs(p[1] - origin[1])
  return horizontal ? [p[0], origin[1]] : [origin[0], p[1]]
}

/** Remove repeated points and middle points of straight runs. */
export function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) {
    const last = out[out.length - 1]
    if (last && Math.abs(last[0] - p[0]) < 1e-6 && Math.abs(last[1] - p[1]) < 1e-6) continue
    if (out.length >= 2) {
      const a = out[out.length - 2]
      const b = last
      const collinear =
        (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(b[0] - p[0]) < 1e-6) ||
        (Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(b[1] - p[1]) < 1e-6)
      if (collinear) out[out.length - 1] = p
      else out.push(p)
    } else {
      out.push(p)
    }
  }
  return out
}

/**
 * Right-angle route from a to b. Each end attached to a box leaves straight out of its side
 * for a short stub, then the route turns once (L) or twice (Z) to meet the other end.
 */
export function routeElbow(a: Pt, aSide: Side | null, b: Pt, bSide: Side | null): Pt[] {
  const a1: Pt = aSide ? [a[0] + DIR[aSide][0] * STUB, a[1] + DIR[aSide][1] * STUB] : a
  const b1: Pt = bSide ? [b[0] + DIR[bSide][0] * STUB, b[1] + DIR[bSide][1] * STUB] : b
  const horizontal = (side: Side | null, fallback: boolean) => (side ? side === 'left' || side === 'right' : fallback)
  const wide = Math.abs(b1[0] - a1[0]) >= Math.abs(b1[1] - a1[1])
  const aH = horizontal(aSide, wide)
  const bH = horizontal(bSide, aH)

  // Both ends on the same side: turn beyond the farther one, or the line would cut back through its box.
  const between = (p: number, q: number) =>
    aSide !== bSide || !aSide ? (p + q) / 2 : aSide === 'right' || aSide === 'bottom' ? Math.max(p, q) : Math.min(p, q)
  const mid: Pt[] = []
  if (aH && bH) {
    const mx = between(a1[0], b1[0])
    mid.push([mx, a1[1]], [mx, b1[1]])
  } else if (!aH && !bH) {
    const my = between(a1[1], b1[1])
    mid.push([a1[0], my], [b1[0], my])
  } else if (aH) {
    mid.push([b1[0], a1[1]])
  } else {
    mid.push([a1[0], b1[1]])
  }
  return simplify([a, a1, ...mid, b1, b])
}

/** Resolve a connector end to a point (and side, when attached to an existing box). */
export function resolveEnd(end: ConnectorEnd, lookup: (id: string) => NodeItem | undefined): { pt: Pt; side: Side | null } {
  if ('nodeId' in end) {
    const node = lookup(end.nodeId)
    if (node) return { pt: sidePoint(node, end.side), side: end.side }
    return { pt: [0, 0], side: null }
  }
  return { pt: [end.x, end.y], side: null }
}

/** The same route moved to new ends, or null when the ends didn't move by the same amount. */
function shiftedRoute(points: Pt[], a: Pt, b: Pt): Pt[] | null {
  if (points.length < 2) return null
  const last = points[points.length - 1]
  const dx = a[0] - points[0][0]
  const dy = a[1] - points[0][1]
  if (Math.abs(b[0] - last[0] - dx) > 0.5 || Math.abs(b[1] - last[1] - dy) > 0.5) return null
  return Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6 ? points : points.map(([x, y]): Pt => [x + dx, y + dy])
}

/** Recompute a connector's route from the current boxes. */
export function rerouteConnector(conn: ConnectorItem, lookup: (id: string) => NodeItem | undefined): ConnectorItem {
  const a = resolveEnd(conn.from, lookup)
  const b = resolveEnd(conn.to, lookup)
  if (conn.laidOut) {
    const kept = shiftedRoute(conn.points, a.pt, b.pt)
    if (kept) return { ...conn, points: kept }
    const { laidOut: _dropped, ...rest } = conn
    conn = rest
  }
  const points =
    conn.routing === 'elbow'
      ? routeElbow(a.pt, a.side, b.pt, b.side)
      : conn.routing === 'curve'
        ? connectorCurve(a.pt, a.side, b.pt, b.side)
        : [a.pt, b.pt]
  return { ...conn, points }
}

export function connectsTo(conn: ConnectorItem, nodeIds: Set<string>): boolean {
  return ('nodeId' in conn.from && nodeIds.has(conn.from.nodeId)) || ('nodeId' in conn.to && nodeIds.has(conn.to.nodeId))
}

/** Ids of connectors attached to any of the given boxes. */
export function attachedConnectorIds(items: readonly SceneItem[], nodeIds: Set<string>): string[] {
  return items.filter((i): i is ConnectorItem => i.type === 'connector' && connectsTo(i, nodeIds)).map((i) => i.id)
}

/** Where a connector's label sits (its center). */
export function connectorLabelPoint(conn: ConnectorItem): Pt {
  return pointAlong(conn.points, conn.laidOut?.labelAt ?? 0.5)
}

/** Point at a fraction (0..1) of a polyline's length. */
export function pointAlong(pts: Pt[], fraction: number): Pt {
  if (pts.length === 0) return [0, 0]
  let total = 0
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  let remaining = total * fraction
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (seg >= remaining && seg > 0) {
      const t = remaining / seg
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    }
    remaining -= seg
  }
  return pts[pts.length - 1]
}

/** Width available for text inside a box (diamonds and pills have less room). */
export function nodeTextWidth(node: Pick<NodeItem, 'shape' | 'width' | 'height'>): number {
  const usable =
    node.shape === 'decision' ? node.width * 0.58 : node.shape === 'terminal' ? node.width - node.height * 0.4 : node.width
  return Math.max(20, usable - NODE_PAD * 2)
}

/** Greedy word wrap; words longer than a line are broken. Blank lines are kept. */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue
      const candidate = line + word
      if (measure(candidate.trimEnd()) <= maxWidth || !line.trim()) {
        if (measure(candidate.trimEnd()) <= maxWidth) {
          line = candidate
          continue
        }
        // A single word wider than the box: break it by characters.
        for (const ch of word) {
          if (measure(line + ch) > maxWidth && line) {
            lines.push(line)
            line = ''
          }
          line += ch
        }
        continue
      }
      lines.push(line.trimEnd())
      line = word.trimStart()
    }
    lines.push(line.trimEnd())
  }
  return lines
}

/** Box height needed to fit `lineCount` lines of text (diamonds need more, as text sits in their middle). */
export function nodeHeightForLines(shape: NodeShape, lineCount: number, fontSize: number, lineHeight: number): number {
  const textH = lineCount * fontSize * lineHeight + NODE_PAD * 2
  return shape === 'decision' ? textH / 0.58 : textH
}
