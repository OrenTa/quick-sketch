import { curveGeometry, curveLineWidth, rainbowColor, type Pt } from './curves'
import { flowLineWidth, nodeFontSize, nodeHeightForLines, nodeTextWidth, polylineMidpoint, wrapText } from './flow'
import { arrowHead, arrowHeadSize } from './geometry'
import { fillShape } from './fill'
import { imageRegistry } from './images'
import { buildStrokePath } from './strokePath'
import type { ConnectorItem, CurveItem, NodeItem, SceneItem, ShapeItem } from './types'

/** Cached drawable geometry: a single path, or colored chunks for rainbow curves. */
export type Geometry = Path2D | { chunks: { path: Path2D; color: string }[] } | null

/** Rainbow curves are split into this many color bands along their length. */
const RAINBOW_CHUNKS = 64

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
export const LINE_HEIGHT = 1.25

/** Brush size (S/M/L) → font size for text, in world units. */
export function fontSizeFor(brushSize: number): number {
  return ({ 4: 16, 8: 24, 16: 40 } as Record<number, number>)[brushSize] ?? Math.round(brushSize * 3)
}

export function cssFont(fontSize: number): string {
  return `${fontSize}px ${FONT_FAMILY}`
}

let measureCtx: CanvasRenderingContext2D | null = null

function measurer(fontSize: number): (s: string) => number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  const ctx = measureCtx
  return (s) => {
    ctx.font = cssFont(fontSize)
    return ctx.measureText(s).width
  }
}

/** Lines of a box's text after wrapping to its width (cached per item object). */
const nodeLinesCache = new WeakMap<NodeItem, string[]>()
export function nodeLines(node: NodeItem): string[] {
  let lines = nodeLinesCache.get(node)
  if (!lines) {
    lines = node.text ? wrapText(node.text, nodeTextWidth(node), measurer(nodeFontSize(node.size))) : []
    nodeLinesCache.set(node, lines)
  }
  return lines
}

/**
 * Grow a box's height (never shrink) so its wrapped text fits. It grows evenly up and down,
 * keeping its center, so its side connection points (and straight arrows) stay put.
 */
export function fitNodeHeight(node: NodeItem): NodeItem {
  const lines = wrapText(node.text, nodeTextWidth(node), measurer(nodeFontSize(node.size)))
  const needed = nodeHeightForLines(node.shape, Math.max(1, lines.length), nodeFontSize(node.size), LINE_HEIGHT)
  return needed > node.height ? { ...node, height: needed, y: node.y - (needed - node.height) / 2 } : node
}

export function labelFontSize(size: number): number {
  return Math.round(nodeFontSize(size) * 0.85)
}

/** Measure a connector label in world units. */
export function measureLabel(text: string, size: number): { labelWidth: number; labelHeight: number } {
  if (!text) return { labelWidth: 0, labelHeight: 0 }
  const m = measureText(text, labelFontSize(size))
  return { labelWidth: m.width, labelHeight: m.height }
}

/** Measure multi-line text in world units, matching how drawItem renders it. */
export function measureText(text: string, fontSize: number): { width: number; height: number } {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = cssFont(fontSize)
  const lines = text.split('\n')
  const width = Math.max(...lines.map((l) => measureCtx!.measureText(l).width), 0)
  return { width: Math.ceil(width), height: Math.ceil(lines.length * fontSize * LINE_HEIGHT) }
}

export function buildShapePath(item: ShapeItem): Path2D {
  const p = new Path2D()
  const { x1, y1, x2, y2 } = item
  switch (item.shape) {
    case 'line':
      p.moveTo(x1, y1)
      p.lineTo(x2, y2)
      break
    case 'arrow': {
      p.moveTo(x1, y1)
      p.lineTo(x2, y2)
      const head = arrowHead(item)
      if (head) {
        p.moveTo(head[0][0], head[0][1])
        p.lineTo(x2, y2)
        p.lineTo(head[1][0], head[1][1])
      }
      break
    }
    case 'rect':
      p.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1))
      break
    case 'ellipse':
      p.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2)
      break
  }
  return p
}

/** Point ranges [from, to) per color band; consecutive bands share an endpoint so lines join up. */
function chunkRanges(n: number, rainbow: boolean): [number, number][] {
  if (!rainbow) return [[0, n]]
  const out: [number, number][] = []
  for (let c = 0; c < RAINBOW_CHUNKS; c++) {
    const from = Math.floor((c * n) / RAINBOW_CHUNKS)
    const to = Math.min(n, Math.floor(((c + 1) * n) / RAINBOW_CHUNKS) + 1)
    if (to - from > 1) out.push([from, to])
  }
  return out
}

/** Trace normalized curve points [from, to) into a path in world coordinates. Returns the last point. */
function traceCurve(
  path: Path2D | CanvasRenderingContext2D,
  item: CurveItem,
  pts: Pt[],
  from: number,
  to: number,
): [number, number] | null {
  let penDown = false
  let last: [number, number] | null = null
  for (let i = from; i < to; i++) {
    const [nx, ny] = pts[i]
    if (Number.isNaN(nx)) {
      penDown = false
      continue
    }
    const x = item.cx + nx * item.rx
    const y = item.cy + ny * item.ry
    if (penDown) path.lineTo(x, y)
    else path.moveTo(x, y)
    penDown = true
    last = [x, y]
  }
  return last
}

function buildCurveGeometry(item: CurveItem): Geometry {
  const pts = curveGeometry(item.family, item.params).points
  const ranges = chunkRanges(pts.length, item.rainbow)
  if (!item.rainbow) {
    const path = new Path2D()
    traceCurve(path, item, pts, 0, pts.length)
    return path
  }
  return {
    chunks: ranges.map(([from, to], i) => {
      const path = new Path2D()
      traceCurve(path, item, pts, from, to)
      return { path, color: rainbowColor(i / Math.max(1, ranges.length - 1)) }
    }),
  }
}

/**
 * Draw the first `progress` (0–1) of a curve, for the "drawing itself" animation.
 * Returns the pen tip in world coordinates.
 */
export function drawCurveProgress(
  ctx: CanvasRenderingContext2D,
  item: CurveItem,
  progress: number,
): { tip: [number, number] | null; color: string } {
  const pts = curveGeometry(item.family, item.params).points
  const end = Math.max(2, Math.min(pts.length, Math.ceil(pts.length * progress)))
  const ranges = chunkRanges(pts.length, item.rainbow)
  setCurveStyle(ctx, item)
  let tip: [number, number] | null = null
  let color = item.color
  for (let i = 0; i < ranges.length; i++) {
    const [from, to] = ranges[i]
    if (from >= end) break
    color = item.rainbow ? rainbowColor(i / Math.max(1, ranges.length - 1)) : item.color
    ctx.beginPath()
    tip = traceCurve(ctx, item, pts, from, Math.min(to, end)) ?? tip
    ctx.strokeStyle = color
    ctx.stroke()
  }
  return { tip, color }
}

function setCurveStyle(ctx: CanvasRenderingContext2D, item: CurveItem): void {
  ctx.lineWidth = curveLineWidth(item)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

/** Geometry to cache for an item. `complete: false` is for an in-progress pen stroke. */
export function buildItemGeometry(item: SceneItem, complete = true): Geometry {
  switch (item.type) {
    case 'stroke':
      return buildStrokePath(item, complete)
    case 'shape':
      return buildShapePath(item)
    case 'curve':
      return buildCurveGeometry(item)
    case 'node':
      return buildNodePath(item)
    case 'text':
    case 'image':
    case 'connector':
      return null
  }
}

function buildNodePath(node: NodeItem): Path2D {
  const p = new Path2D()
  const { x, y, width: w, height: h } = node
  if (node.shape === 'decision') {
    p.moveTo(x + w / 2, y)
    p.lineTo(x + w, y + h / 2)
    p.lineTo(x + w / 2, y + h)
    p.lineTo(x, y + h / 2)
    p.closePath()
  } else {
    p.roundRect(x, y, w, h, node.shape === 'terminal' ? h / 2 : 6)
  }
  return p
}

const fillPaths = new WeakMap<SceneItem, Path2D | null>()

/** The item's fill area as a path (world units), or null if it can't be filled. */
function fillPath(item: SceneItem): Path2D | null {
  if (fillPaths.has(item)) return fillPaths.get(item)!
  const shape = fillShape(item)
  let path: Path2D | null = null
  if (shape) {
    path = new Path2D()
    for (const poly of shape.polys) {
      poly.forEach(([x, y], i) => (i ? path!.lineTo(x, y) : path!.moveTo(x, y)))
      path.closePath()
    }
  }
  fillPaths.set(item, path)
  return path
}

/** Paint a filled item's interior (under its outline). */
function drawFill(ctx: CanvasRenderingContext2D, item: SceneItem & { fill?: string }): void {
  if (!item.fill) return
  const path = fillPath(item)
  if (!path) return
  ctx.fillStyle = item.fill
  ctx.fill(path, 'evenodd')
}

function drawNode(ctx: CanvasRenderingContext2D, node: NodeItem, path: Path2D | null, hideText: boolean): void {
  if (path && node.fill) {
    ctx.fillStyle = node.fill
    ctx.fill(path)
    ctx.strokeStyle = node.color
    ctx.lineWidth = flowLineWidth(node.size)
    ctx.lineJoin = 'round'
    ctx.stroke(path)
  } else if (path) {
    ctx.fillStyle = '#ffffff'
    ctx.fill(path)
    ctx.globalAlpha *= 0.05
    ctx.fillStyle = node.color
    ctx.fill(path)
    ctx.globalAlpha /= 0.05
    ctx.strokeStyle = node.color
    ctx.lineWidth = flowLineWidth(node.size)
    ctx.lineJoin = 'round'
    ctx.stroke(path)
  }
  if (hideText) return
  const lines = nodeLines(node)
  if (lines.length === 0) return
  const fs = nodeFontSize(node.size)
  const lh = fs * LINE_HEIGHT
  const cx = node.x + node.width / 2
  const top = node.y + node.height / 2 - (lines.length * lh) / 2
  ctx.fillStyle = node.color
  ctx.font = cssFont(fs)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => ctx.fillText(line, cx, top + (i + 0.5) * lh))
  ctx.textAlign = 'start'
}

function drawConnector(ctx: CanvasRenderingContext2D, conn: ConnectorItem, hideLabel: boolean): void {
  const pts = conn.points
  if (pts.length < 2) return
  const lw = flowLineWidth(conn.size)
  const head = arrowHeadSize(lw)
  // Stop the line short of the tip so it doesn't poke through the arrowhead.
  const [ex, ey] = pts[pts.length - 1]
  const [px, py] = pts[pts.length - 2]
  const len = Math.hypot(ex - px, ey - py) || 1
  const ux = (ex - px) / len
  const uy = (ey - py) / len
  const shorten = Math.min(head * 0.8, len)
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length - 1; i++) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.lineTo(ex - ux * shorten, ey - uy * shorten)
  ctx.strokeStyle = conn.color
  ctx.lineWidth = lw
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.stroke()
  // Filled arrowhead pointing along the last segment.
  const wing = head * 0.45
  ctx.beginPath()
  ctx.moveTo(ex, ey)
  ctx.lineTo(ex - ux * head - uy * wing, ey - uy * head + ux * wing)
  ctx.lineTo(ex - ux * head + uy * wing, ey - uy * head - ux * wing)
  ctx.closePath()
  ctx.fillStyle = conn.color
  ctx.fill()

  if (!conn.label || hideLabel) return
  const [mx, my] = polylineMidpoint(pts)
  const fs = labelFontSize(conn.size)
  const w = conn.labelWidth + 12
  const h = conn.labelHeight + 6
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(mx - w / 2, my - h / 2, w, h, 4)
  ctx.fill()
  ctx.fillStyle = conn.color
  ctx.font = cssFont(fs)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = conn.label.split('\n')
  const lh = fs * LINE_HEIGHT
  lines.forEach((line, i) => ctx.fillText(line, mx, my - (lines.length * lh) / 2 + (i + 0.5) * lh))
  ctx.textAlign = 'start'
}

/**
 * Draw one item in world coordinates (the caller sets the camera transform).
 * `hideText` skips a box's text or an arrow's label (while it is being edited in an overlay).
 */
export function drawItem(ctx: CanvasRenderingContext2D, item: SceneItem, geom: Geometry, hideText = false): void {
  switch (item.type) {
    case 'node':
      drawNode(ctx, item, geom instanceof Path2D ? geom : null, hideText)
      break
    case 'connector':
      drawConnector(ctx, item, hideText)
      break
    case 'stroke':
      drawFill(ctx, item)
      ctx.fillStyle = item.color
      if (geom instanceof Path2D) ctx.fill(geom)
      break
    case 'shape':
      drawFill(ctx, item)
      ctx.strokeStyle = item.color
      ctx.lineWidth = item.size
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (geom instanceof Path2D) ctx.stroke(geom)
      break
    case 'curve':
      drawFill(ctx, item)
      setCurveStyle(ctx, item)
      if (geom instanceof Path2D) {
        ctx.strokeStyle = item.color
        ctx.stroke(geom)
      } else if (geom) {
        for (const chunk of geom.chunks) {
          ctx.strokeStyle = chunk.color
          ctx.stroke(chunk.path)
        }
      }
      break
    case 'image': {
      const bitmap = imageRegistry.get(item.assetId)
      if (bitmap) {
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(bitmap, item.x, item.y, item.width, item.height)
      } else {
        // Still loading (or missing): a light placeholder box in its place.
        ctx.fillStyle = 'rgba(0, 0, 0, 0.05)'
        ctx.fillRect(item.x, item.y, item.width, item.height)
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.15)'
        ctx.lineWidth = 1
        ctx.strokeRect(item.x, item.y, item.width, item.height)
      }
      break
    }
    case 'text': {
      ctx.fillStyle = item.color
      ctx.font = cssFont(item.fontSize)
      // 'middle' of each line box matches how the browser centers text in a CSS line-height,
      // so the canvas text lines up with the editing textarea.
      ctx.textBaseline = 'middle'
      const lh = item.fontSize * LINE_HEIGHT
      item.text.split('\n').forEach((line, i) => ctx.fillText(line, item.x, item.y + (i + 0.5) * lh))
      break
    }
  }
}
