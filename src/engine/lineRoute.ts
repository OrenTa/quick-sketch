import { routeElbow, sideDir, type Pt } from './flow'
import type { LineRoute, ShapeItem, Side } from './types'

/**
 * Line shapes (pure — no DOM): a line/arrow from (x1, y1) to (x2, y2) can be drawn straight,
 * as a gentle curve, or as a right-angle "elbow". The item stores only `route`; the path is
 * computed here (and cached per item, since items are immutable).
 */

export const LINE_ROUTES: readonly LineRoute[] = ['straight', 'curve', 'elbow']

const CURVE_STEPS = 32
/** How far a free curve bows out, as a share of the line's length. */
const BOW = 0.2

/** Points along a cubic Bézier from a to b with control points c1, c2. */
export function cubicPoints(a: Pt, c1: Pt, c2: Pt, b: Pt, steps = CURVE_STEPS): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    const w0 = u * u * u
    const w1 = 3 * u * u * t
    const w2 = 3 * u * t * t
    const w3 = t * t * t
    out.push([w0 * a[0] + w1 * c1[0] + w2 * c2[0] + w3 * b[0], w0 * a[1] + w1 * c1[1] + w2 * c2[1] + w3 * b[1]])
  }
  return out
}

/** A gentle arc from a to b, bowing to the left of the direction of travel (up for a left→right line). */
export function bowCurve(a: Pt, b: Pt): Pt[] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  if (Math.hypot(dx, dy) < 1e-6) return [a, b]
  // Normal (dy, -dx) has the line's length; scaling by BOW*4/3 makes the middle bulge BOW*length.
  const k = (BOW * 4) / 3
  const nx = dy * k
  const ny = -dx * k
  const c1: Pt = [a[0] + dx / 3 + nx, a[1] + dy / 3 + ny]
  const c2: Pt = [a[0] + (dx * 2) / 3 + nx, a[1] + (dy * 2) / 3 + ny]
  return cubicPoints(a, c1, c2, b)
}

/**
 * A smooth curve between two connector ends: each end attached to a box leaves straight out of
 * its side, then the curve bends round to meet the other end.
 */
export function connectorCurve(a: Pt, aSide: Side | null, b: Pt, bSide: Side | null): Pt[] {
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (dist < 1e-6) return [a, b]
  if (!aSide && !bSide) return [a, b]
  const reach = Math.max(30, dist * 0.45)
  const ctrl = (p: Pt, side: Side | null, other: Pt): Pt => {
    if (!side) return [p[0] + (other[0] - p[0]) * 0.3, p[1] + (other[1] - p[1]) * 0.3]
    const [ux, uy] = sideDir(side)
    return [p[0] + ux * reach, p[1] + uy * reach]
  }
  return cubicPoints(a, ctrl(a, aSide, b), ctrl(b, bSide, a), b)
}

/**
 * A curve that leaves `a` straight out along `na` and arrives at `b` coming straight in against
 * `nb` (each a surface normal pointing out toward the line), so it meets both surfaces at right
 * angles. An end without a normal just heads toward the other end. No normals at all: a gentle bow.
 */
export function perpendicularCurve(a: Pt, na: Pt | null, b: Pt, nb: Pt | null): Pt[] {
  if (!na && !nb) return bowCurve(a, b)
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (dist < 1e-6) return [a, b]
  const reach = Math.max(30, dist * 0.45)
  const ctrl = (p: Pt, n: Pt | null, other: Pt): Pt =>
    n ? [p[0] + n[0] * reach, p[1] + n[1] * reach] : [p[0] + (other[0] - p[0]) * 0.3, p[1] + (other[1] - p[1]) * 0.3]
  return cubicPoints(a, ctrl(a, na, b), ctrl(b, nb, a), b)
}

/** The box side a surface normal points out of, when it is (nearly) horizontal or vertical. */
export function normalSide(n: Pt | null | undefined): Side | null {
  if (!n) return null
  if (Math.abs(n[0]) > 0.9) return n[0] > 0 ? 'right' : 'left'
  if (Math.abs(n[1]) > 0.9) return n[1] > 0 ? 'bottom' : 'top'
  return null
}

/** The route of a polyline between two points, with the surface normals at its ends (if any). */
export function routePoints(route: LineRoute, a: Pt, b: Pt, na: Pt | null = null, nb: Pt | null = null): Pt[] {
  switch (route) {
    case 'straight':
      return [a, b]
    case 'curve':
      return perpendicularCurve(a, na, b, nb)
    case 'elbow':
      return routeElbow(a, normalSide(na), b, normalSide(nb))
  }
}

export function shapeRoute(item: ShapeItem): LineRoute {
  return item.route ?? 'straight'
}

interface Cached {
  x1: number
  y1: number
  x2: number
  y2: number
  route: LineRoute
  na: Pt | undefined
  nb: Pt | undefined
  pts: Pt[]
}

/** Per-item cache. Checked against the ends too: the line being drawn is updated in place. */
const cache = new WeakMap<ShapeItem, Cached>()

/** The path a line/arrow shape is drawn along (straight: just its two ends). */
export function shapeLinePoints(item: ShapeItem): Pt[] {
  const { x1, y1, x2, y2 } = item
  const route = shapeRoute(item)
  const na = item.startNormal
  const nb = item.endNormal
  const c = cache.get(item)
  if (c && c.x1 === x1 && c.y1 === y1 && c.x2 === x2 && c.y2 === y2 && c.route === route && c.na === na && c.nb === nb) return c.pts
  const pts = routePoints(route, [x1, y1], [x2, y2], na ?? null, nb ?? null)
  cache.set(item, { x1, y1, x2, y2, route, na, nb, pts })
  return pts
}
