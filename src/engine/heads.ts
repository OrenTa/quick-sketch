import type { ConnectorItem, LineHead, ShapeItem } from './types'

/**
 * Line / arrow ends (pure — no DOM). A "head" is drawn at one end of a polyline:
 *  - arrow: open chevron; triangle: filled; bar: a cross-line; dot: a filled circle.
 * `lineWithHeads` turns a polyline + two heads into what to draw: the (slightly shortened)
 * line, open polylines to stroke and closed polygons to fill.
 */

type Pt = [number, number]

export const LINE_HEADS: readonly LineHead[] = ['none', 'arrow', 'triangle', 'bar', 'dot']

/** Effective ends of a line/arrow shape (rect/ellipse have none). */
export function shapeHeads(item: ShapeItem): { start: LineHead; end: LineHead } {
  if (item.shape !== 'line' && item.shape !== 'arrow') return { start: 'none', end: 'none' }
  return { start: item.startHead ?? 'none', end: item.endHead ?? (item.shape === 'arrow' ? 'arrow' : 'none') }
}

/** Effective ends of a connector: a filled triangle at the end unless changed. */
export function connectorHeads(item: ConnectorItem): { start: LineHead; end: LineHead } {
  return { start: item.startHead ?? 'none', end: item.endHead ?? 'triangle' }
}

/** Head length for a shape's line width. */
export function shapeHeadLength(lineWidth: number): number {
  return Math.max(12, lineWidth * 3)
}

export interface HeadParts {
  /** Open polylines to stroke. */
  open: Pt[][]
  /** Closed polygons to fill. */
  filled: Pt[][]
  /** How far the line should stop short of the tip so it doesn't poke through. */
  inset: number
}

/** Geometry of one head at `tip`, with `u` the unit direction the line travels at that end. */
export function headParts(kind: LineHead, tip: Pt, u: Pt, len: number): HeadParts {
  const [tx, ty] = tip
  const [ux, uy] = u
  const nx = -uy
  const ny = ux
  const bx = tx - ux * len
  const by = ty - uy * len
  const wing = len * 0.47
  switch (kind) {
    case 'none':
      return { open: [], filled: [], inset: 0 }
    case 'arrow':
      return { open: [[[bx + nx * wing, by + ny * wing], tip, [bx - nx * wing, by - ny * wing]]], filled: [], inset: 0 }
    case 'triangle':
      return { open: [], filled: [[tip, [bx + nx * wing, by + ny * wing], [bx - nx * wing, by - ny * wing]]], inset: len * 0.8 }
    case 'bar': {
      const half = len * 0.5
      return { open: [[[tx + nx * half, ty + ny * half], [tx - nx * half, ty - ny * half]]], filled: [], inset: 0 }
    }
    case 'dot': {
      const r = len * 0.35
      const cx = tx - ux * r
      const cy = ty - uy * r
      const poly: Pt[] = []
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        poly.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
      }
      return { open: [], filled: [poly], inset: r }
    }
  }
}

export interface LineParts {
  /** The line itself, ends pulled in where a filled head sits. */
  line: Pt[]
  open: Pt[][]
  filled: Pt[][]
}

function unit(from: Pt, to: Pt): Pt | null {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  const len = Math.hypot(dx, dy)
  return len < 1e-9 ? null : [dx / len, dy / len]
}

/** A polyline with heads at both ends. Heads are shortened on very short lines so they never overlap. */
export function lineWithHeads(points: readonly Pt[], start: LineHead, end: LineHead, headLen: number): LineParts {
  const line = points.map((p): Pt => [p[0], p[1]])
  const out: LineParts = { line, open: [], filled: [] }
  if (points.length < 2) return out
  const first = points[0]
  const last = points[points.length - 1]
  const startDir = unit(points[1], first)
  const endDir = unit(points[points.length - 2], last)
  // Total length of the first/last segments caps the head so two heads on one segment fit.
  const lenFirst = Math.hypot(points[1][0] - first[0], points[1][1] - first[1])
  const lenLast = Math.hypot(last[0] - points[points.length - 2][0], last[1] - points[points.length - 2][1])
  const both = points.length === 2 && start !== 'none' && end !== 'none'
  const cap = (segLen: number) => Math.min(headLen, segLen * (both ? 0.45 : 0.6))
  if (end !== 'none' && endDir) {
    const len = cap(lenLast)
    const parts = headParts(end, last, endDir, len)
    out.open.push(...parts.open)
    out.filled.push(...parts.filled)
    line[line.length - 1] = [last[0] - endDir[0] * parts.inset, last[1] - endDir[1] * parts.inset]
  }
  if (start !== 'none' && startDir) {
    const len = cap(lenFirst)
    const parts = headParts(start, first, startDir, len)
    out.open.push(...parts.open)
    out.filled.push(...parts.filled)
    line[0] = [first[0] - startDir[0] * parts.inset, first[1] - startDir[1] * parts.inset]
  }
  return out
}

/** Dash pattern of dashed lines, for a line width. */
export function dashPattern(lineWidth: number): number[] {
  return [4 + lineWidth * 2, 4 + lineWidth * 2]
}

/** Draw line parts with the current ctx line width / cap settings. Only the line itself is dashed, never its heads. */
export function strokeLineParts(ctx: CanvasRenderingContext2D, parts: LineParts, color: string, dashed = false): void {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  parts.line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  if (dashed) ctx.setLineDash(dashPattern(ctx.lineWidth))
  ctx.stroke()
  if (dashed) ctx.setLineDash([])
  for (const poly of parts.open) {
    ctx.beginPath()
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
  for (const poly of parts.filled) {
    ctx.beginPath()
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fill()
    ctx.stroke() // a thin outline keeps small heads from looking pinched
  }
}
