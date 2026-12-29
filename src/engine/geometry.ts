import { fillContains } from './fill'
import { curveGeometry, curveLineWidth } from './curves'
import { flowLineWidth, polylineMidpoint } from './flow'
import { lineWithHeads, shapeHeadLength, shapeHeads } from './heads'
import { shapeLinePoints } from './lineRoute'
import type { ConnectorItem, CurveItem, Rect, SceneItem, ShapeItem } from './types'

type Vec = [number, number]
type Segment = [ax: number, ay: number, bx: number, by: number]

const ELLIPSE_SEGMENTS = 64

/** The shape's outline as line segments (ellipses approximated by a polygon). */
export function shapeSegments(item: ShapeItem): Segment[] {
  const { x1, y1, x2, y2 } = item
  switch (item.shape) {
    case 'line':
    case 'arrow': {
      const { start, end } = shapeHeads(item)
      const pts = shapeLinePoints(item)
      const parts = lineWithHeads(pts, start, end, shapeHeadLength(item.size))
      const segs: Segment[] = []
      for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]])
      for (const poly of [...parts.open, ...parts.filled]) {
        for (let i = 1; i < poly.length; i++) segs.push([poly[i - 1][0], poly[i - 1][1], poly[i][0], poly[i][1]])
      }
      return segs
    }
    case 'rect':
      return [
        [x1, y1, x2, y1],
        [x2, y1, x2, y2],
        [x2, y2, x1, y2],
        [x1, y2, x1, y1],
      ]
    case 'ellipse': {
      const cx = (x1 + x2) / 2
      const cy = (y1 + y2) / 2
      const rx = Math.abs(x2 - x1) / 2
      const ry = Math.abs(y2 - y1) / 2
      const segs: Segment[] = []
      let prev: Vec = [cx + rx, cy]
      for (let i = 1; i <= ELLIPSE_SEGMENTS; i++) {
        const a = (i / ELLIPSE_SEGMENTS) * Math.PI * 2
        const next: Vec = [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]
        segs.push([prev[0], prev[1], next[0], next[1]])
        prev = next
      }
      return segs
    }
  }
}

/** Conservative world-space bounds of an item. */
export function itemBounds(item: SceneItem): Rect {
  if (item.type === 'text' || item.type === 'image' || item.type === 'icon') {
    return { minX: item.x, minY: item.y, maxX: item.x + item.width, maxY: item.y + item.height }
  }
  if (item.type === 'node') {
    const pad = flowLineWidth(item.size)
    return { minX: item.x - pad, minY: item.y - pad, maxX: item.x + item.width + pad, maxY: item.y + item.height + pad }
  }
  if (item.type === 'connector') return connectorBounds(item)
  if (item.type === 'curve') {
    const b = curveGeometry(item.family, item.params).bounds
    const pad = curveLineWidth(item)
    return {
      minX: item.cx + b.minX * item.rx - pad,
      minY: item.cy + b.minY * item.ry - pad,
      maxX: item.cx + b.maxX * item.rx + pad,
      maxY: item.cy + b.maxY * item.ry + pad,
    }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = (x: number, y: number) => {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  if (item.type === 'stroke') {
    for (const [x, y] of item.points) add(x, y)
  } else {
    for (const [ax, ay, bx, by] of shapeSegments(item)) {
      add(ax, ay)
      add(bx, by)
    }
  }
  const pad = item.size
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
}

/** Bounds without the line width around boxes and shapes: where their outline runs. */
export function outlineBounds(item: SceneItem): Rect {
  const b = itemBounds(item)
  const pad = item.type === 'shape' ? item.size : item.type === 'node' ? flowLineWidth(item.size) : 0
  return { minX: b.minX + pad, minY: b.minY + pad, maxX: b.maxX - pad, maxY: b.maxY - pad }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY
}

export function unionRects(rects: Iterable<Rect>): Rect | null {
  let out: Rect | null = null
  for (const r of rects) {
    out = out
      ? {
          minX: Math.min(out.minX, r.minX),
          minY: Math.min(out.minY, r.minY),
          maxX: Math.max(out.maxX, r.maxX),
          maxY: Math.max(out.maxY, r.maxY),
        }
      : { ...r }
  }
  return out
}

function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx - px
  const cy = ay + t * dy - py
  return cx * cx + cy * cy
}

/**
 * True if a circle of radius `r` at (x, y) touches the item: a stroke's or shape's
 * visible line (shapes are outlines, so their interior doesn't count), or a text/image box.
 */
export function itemHitTest(item: SceneItem, x: number, y: number, r: number): boolean {
  if ('fill' in item && item.fill && fillContains(item, x, y)) return true // a filled shape is solid
  if (item.type === 'connector') return connectorHitTest(item, x, y, r)
  if (item.type === 'text' || item.type === 'image' || item.type === 'node' || item.type === 'icon') {
    return x >= item.x - r && x <= item.x + item.width + r && y >= item.y - r && y <= item.y + item.height + r
  }
  if (item.type === 'curve') return curveHitTest(item, x, y, r)
  const reach = item.size / 2 + r
  const reachSq = reach * reach
  if (item.type === 'shape') {
    return shapeSegments(item).some(([ax, ay, bx, by]) => distToSegmentSq(x, y, ax, ay, bx, by) <= reachSq)
  }
  const pts = item.points
  if (pts.length === 1) return distToSegmentSq(x, y, pts[0][0], pts[0][1], pts[0][0], pts[0][1]) <= reachSq
  for (let i = 1; i < pts.length; i++) {
    if (distToSegmentSq(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reachSq) return true
  }
  return false
}

/** Half-extent of an arrowhead, for bounds. */
export function arrowHeadSize(lineWidth: number): number {
  return 8 + lineWidth * 2
}

export function connectorLabelRect(conn: ConnectorItem): Rect | null {
  if (!conn.label) return null
  const [mx, my] = polylineMidpoint(conn.points)
  const w = conn.labelWidth / 2 + 6
  const h = conn.labelHeight / 2 + 3
  return { minX: mx - w, minY: my - h, maxX: mx + w, maxY: my + h }
}

function connectorBounds(conn: ConnectorItem): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of conn.points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const pad = arrowHeadSize(flowLineWidth(conn.size))
  const r = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
  const label = connectorLabelRect(conn)
  return label ? unionRects([r, label])! : r
}

function connectorHitTest(conn: ConnectorItem, x: number, y: number, r: number): boolean {
  const reach = flowLineWidth(conn.size) / 2 + r
  const reachSq = reach * reach
  const pts = conn.points
  for (let i = 1; i < pts.length; i++) {
    if (distToSegmentSq(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reachSq) return true
  }
  const label = connectorLabelRect(conn)
  return label !== null && x >= label.minX - r && x <= label.maxX + r && y >= label.minY - r && y <= label.maxY + r
}

function curveHitTest(item: CurveItem, x: number, y: number, r: number): boolean {
  const reach = curveLineWidth(item) / 2 + r
  const reachSq = reach * reach
  const pts = curveGeometry(item.family, item.params).points
  let prevX = NaN
  let prevY = NaN
  for (const [nx, ny] of pts) {
    if (Number.isNaN(nx)) {
      prevX = NaN
      continue
    }
    const wx = item.cx + nx * item.rx
    const wy = item.cy + ny * item.ry
    if (!Number.isNaN(prevX) && distToSegmentSq(x, y, prevX, prevY, wx, wy) <= reachSq) return true
    prevX = wx
    prevY = wy
  }
  return false
}

/**
 * Apply Shift-constraints to a shape drag: lines/arrows snap to 45° angles,
 * rectangles/ellipses become squares/circles.
 */
export function constrainShapeEnd(shape: ShapeItem['shape'], x1: number, y1: number, x2: number, y2: number): Vec {
  const dx = x2 - x1
  const dy = y2 - y1
  if (shape === 'line' || shape === 'arrow') {
    const len = Math.hypot(dx, dy)
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    return [x1 + len * Math.cos(angle), y1 + len * Math.sin(angle)]
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  return [x1 + side * (Math.sign(dx) || 1), y1 + side * (Math.sign(dy) || 1)]
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY
}

export function rectFromPoints(ax: number, ay: number, bx: number, by: number): Rect {
  return { minX: Math.min(ax, bx), minY: Math.min(ay, by), maxX: Math.max(ax, bx), maxY: Math.max(ay, by) }
}

/**
 * Hit test for selecting with a click: the item's visible line (with `r` slack),
 * or anywhere inside a rectangle, ellipse or text box. Easier to grab than outline-only.
 */
export function itemSelectHit(item: SceneItem, x: number, y: number, r: number): boolean {
  // Lacy curves are hard to hit on the line: anywhere inside their box counts.
  if (item.type === 'curve') return pointInRect(x, y, itemBounds(item))
  if (itemHitTest(item, x, y, r)) return true
  if (item.type !== 'shape') return false
  const { x1, y1, x2, y2 } = item
  if (item.shape === 'rect') return pointInRect(x, y, rectFromPoints(x1, y1, x2, y2))
  if (item.shape === 'ellipse') {
    const rx = Math.abs(x2 - x1) / 2
    const ry = Math.abs(y2 - y1) / 2
    if (rx === 0 || ry === 0) return false
    const nx = (x - (x1 + x2) / 2) / rx
    const ny = (y - (y1 + y2) / 2) / ry
    return nx * nx + ny * ny <= 1
  }
  return false
}
