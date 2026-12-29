import { curveGeometry, curveLineWidth, rainbowColor, type Pt } from './curves'
import { NODE_PAD, STICKY_DEFAULT, flowLineWidth, nodeFontSize, nodeHeightForLines, nodeTextWidth, connectorLabelPoint, wrapText } from './flow'
import { arrowHeadSize } from './geometry'
import { connectorHeads, dashPattern, lineWithHeads, shapeHeads, shapeHeadLength, strokeLineParts, type LineParts } from './heads'
import { drawIcon } from './lineIcons'
import { shapeLinePoints } from './lineRoute'
import { fillShape } from './fill'
import { imageRegistry } from './images'
import { hashSeed, roughEllipse, roughPolyline } from './rough'
import { HIGHLIGHT_ALPHA, buildStrokePath } from './strokePath'
import type { ConnectorItem, CurveItem, NodeItem, SceneItem, ShapeItem, SketchyItem } from './types'

/** Cached drawable geometry: a single path, or colored chunks for rainbow curves. */
export type Geometry = Path2D | { chunks: { path: Path2D; color: string }[] } | null

/** Rainbow curves are split into this many color bands along their length. */
const RAINBOW_CHUNKS = 64

export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
export const LINE_HEIGHT = 1.25

export function cssFont(fontSize: number, bold = false): string {
  return `${bold ? 'bold ' : ''}${fontSize}px ${FONT_FAMILY}`
}

let measureCtx: CanvasRenderingContext2D | null = null

export function measurer(fontSize: number): (s: string) => number {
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
  if (needed <= node.height) return node
  // A sticky note grows downward, like paper; other boxes grow evenly to keep their arrows straight.
  return { ...node, height: needed, y: node.shape === 'sticky' ? node.y : node.y - (needed - node.height) / 2 }
}

/** Rectangles and ellipses can hold text (double-click to write inside). */
export function isTextBox(item: SceneItem): item is ShapeItem {
  return item.type === 'shape' && (item.shape === 'rect' || item.shape === 'ellipse')
}

/** Normalized box of a rect/ellipse (its corners may be stored in any order). */
export function shapeBox(item: ShapeItem): { x: number; y: number; width: number; height: number } {
  const x = Math.min(item.x1, item.x2)
  const y = Math.min(item.y1, item.y2)
  return { x, y, width: Math.abs(item.x2 - item.x1), height: Math.abs(item.y2 - item.y1) }
}

/** An ellipse's inscribed rectangle is ~70% of its box. */
const ELLIPSE_INNER = 0.7

/** Width available for text inside a rect/ellipse. */
export function shapeTextWidth(item: ShapeItem): number {
  const { width } = shapeBox(item)
  const usable = item.shape === 'ellipse' ? width * ELLIPSE_INNER : width
  return Math.max(20, usable - NODE_PAD * 2)
}

const shapeLinesCache = new WeakMap<ShapeItem, string[]>()
export function shapeTextLines(item: ShapeItem): string[] {
  let lines = shapeLinesCache.get(item)
  if (!lines) {
    lines = item.text ? wrapText(item.text, shapeTextWidth(item), measurer(nodeFontSize(item.size))) : []
    shapeLinesCache.set(item, lines)
  }
  return lines
}

/** Grow a rect/ellipse's height evenly up and down (never shrink) so its text fits. */
export function fitShapeHeight(item: ShapeItem): ShapeItem {
  const lines = shapeTextLines(item)
  const fs = nodeFontSize(item.size)
  const textH = Math.max(1, lines.length) * fs * LINE_HEIGHT + NODE_PAD * 2
  const needed = item.shape === 'ellipse' ? textH / ELLIPSE_INNER : textH
  const box = shapeBox(item)
  if (needed <= box.height) return item
  const grow = (needed - box.height) / 2
  const up = item.y1 <= item.y2
  return { ...item, y1: item.y1 + (up ? -grow : grow), y2: item.y2 + (up ? grow : -grow) }
}

function drawShapeText(ctx: CanvasRenderingContext2D, item: ShapeItem): void {
  const lines = shapeTextLines(item)
  if (lines.length === 0) return
  const fs = nodeFontSize(item.size)
  const lh = fs * LINE_HEIGHT
  const { x, y, width, height } = shapeBox(item)
  const top = y + height / 2 - (lines.length * lh) / 2
  ctx.fillStyle = item.color
  ctx.font = cssFont(fs)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => ctx.fillText(line, x + width / 2, top + (i + 0.5) * lh))
  ctx.textAlign = 'start'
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
export function measureText(text: string, fontSize: number, bold = false): { width: number; height: number } {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = cssFont(fontSize, bold)
  const lines = text.split('\n')
  const width = Math.max(...lines.map((l) => measureCtx!.measureText(l).width), 0)
  return { width: Math.ceil(width), height: Math.ceil(lines.length * fontSize * LINE_HEIGHT) }
}

export function buildShapePath(item: ShapeItem): Path2D {
  const p = new Path2D()
  const { x1, y1, x2, y2 } = item
  switch (item.shape) {
    case 'line':
    case 'arrow':
      // Drawn directly (line + heads) in drawItem.
      break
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
    case 'icon':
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
    p.roundRect(x, y, w, h, node.shape === 'terminal' ? h / 2 : node.shape === 'sticky' ? 3 : 6)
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

type XY = [number, number]

/** Hand-drawn outlines cached per item; `key` re-checks the geometry (draft shapes are mutated in place). */
const roughCache = new WeakMap<SceneItem, { key: string; path: Path2D }>()

function polylinesPath(polys: XY[][]): Path2D {
  const path = new Path2D()
  for (const poly of polys) poly.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)))
  return path
}

function cachedRough(item: SketchyItem, key: string, build: (seed: number) => XY[][]): Path2D {
  const hit = roughCache.get(item)
  if (hit && hit.key === key) return hit.path
  const path = polylinesPath(build(hashSeed(item.id)))
  roughCache.set(item, { key, path })
  return path
}

function pointsKey(polys: readonly (readonly XY[])[]): string {
  return polys.map((p) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')).join('|')
}

/** Hand-drawn version of strokeLineParts: wobbly line and open heads; filled heads stay solid. */
function strokeLinePartsRough(ctx: CanvasRenderingContext2D, item: SketchyItem, parts: LineParts, color: string): void {
  const lw = ctx.lineWidth
  const path = cachedRough(item, `${lw}#${pointsKey([parts.line, ...parts.open])}`, (seed) => [
    ...roughPolyline(parts.line, seed, lw),
    ...parts.open.flatMap((head, i) => roughPolyline(head, seed + 101 * (i + 1), lw)),
  ])
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const dashed = item.type === 'connector' && item.dashed
  if (dashed) ctx.setLineDash(dashPattern(lw))
  ctx.stroke(path)
  if (dashed) ctx.setLineDash([])
  for (const poly of parts.filled) {
    ctx.beginPath()
    poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
}

/** Outline points of a box for the hand-drawn look (closed). */
function nodeOutline(node: NodeItem): XY[] {
  const { x, y, width: w, height: h } = node
  if (node.shape === 'decision') return [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2]]
  if (node.shape === 'process' || node.shape === 'sticky') return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
  // Pill: two half circles joined by straight sides, sampled finely enough to wave smoothly.
  const r = Math.min(h / 2, w / 2)
  const pts: XY[] = []
  const arc = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= 12; i++) {
      const a = from + (Math.PI * i) / 12
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
    }
  }
  arc(x + w - r, y + r, -Math.PI / 2)
  arc(x + r, y + h - r, Math.PI / 2)
  return pts
}

function roughNodePath(node: NodeItem, lw: number): Path2D {
  const outline = nodeOutline(node)
  return cachedRough(node, `${lw}#${pointsKey([outline])}`, (seed) => roughPolyline(outline, seed, lw, true))
}

function roughShapePath(item: ShapeItem): Path2D {
  const { x1, y1, x2, y2, size } = item
  return cachedRough(item, `${item.shape}#${size}#${x1},${y1},${x2},${y2}`, (seed) => {
    if (item.shape === 'ellipse')
      return roughEllipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, seed, size)
    const [l, t, r, b] = [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
    return roughPolyline([[l, t], [r, t], [r, b], [l, b]], seed, size, true)
  })
}

function drawNode(ctx: CanvasRenderingContext2D, node: NodeItem, path: Path2D | null, hideText: boolean): void {
  if (node.shape === 'sticky') return drawSticky(ctx, node, path, hideText)
  const outline = (p: Path2D) => (node.sketchy ? roughNodePath(node, flowLineWidth(node.size)) : p)
  if (path && node.fill) {
    ctx.fillStyle = node.fill
    ctx.fill(path)
    ctx.strokeStyle = node.color
    ctx.lineWidth = flowLineWidth(node.size)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke(outline(path))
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
    ctx.lineCap = 'round'
    ctx.stroke(outline(path))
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

/** Sticky note: colored paper with a soft shadow and a slightly darker top strip; no border. */
function drawSticky(ctx: CanvasRenderingContext2D, node: NodeItem, path: Path2D | null, hideText: boolean): void {
  const { x, y, width: w, height: h } = node
  if (path) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.18)'
    ctx.shadowBlur = 10 * ctxScale(ctx)
    ctx.shadowOffsetY = 3 * ctxScale(ctx)
    ctx.fillStyle = node.fill ?? STICKY_DEFAULT
    ctx.fill(path)
    ctx.restore()
    // Top strip where the note would be glued: a touch darker.
    ctx.save()
    ctx.clip(path)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.05)'
    ctx.fillRect(x, y, w, Math.min(h, 14))
    ctx.restore()
  }
  if (hideText) return
  const lines = nodeLines(node)
  if (lines.length === 0) return
  const fs = nodeFontSize(node.size)
  const lh = fs * LINE_HEIGHT
  const cx = x + w / 2
  const top = y + h / 2 - (lines.length * lh) / 2
  ctx.fillStyle = node.color
  ctx.font = cssFont(fs)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, i) => ctx.fillText(line, cx, top + (i + 0.5) * lh))
  ctx.textAlign = 'start'
}

/** Screen pixels per world unit for this context (shadows are measured in screen pixels). */
function ctxScale(ctx: CanvasRenderingContext2D): number {
  const m = ctx.getTransform()
  return Math.hypot(m.a, m.b) || 1
}

function drawConnector(ctx: CanvasRenderingContext2D, conn: ConnectorItem, hideLabel: boolean): void {
  const pts = conn.points
  if (pts.length < 2) return
  const lw = flowLineWidth(conn.size)
  const { start, end } = connectorHeads(conn)
  ctx.lineWidth = lw
  const parts = lineWithHeads(pts, start, end, arrowHeadSize(lw))
  if (conn.sketchy) strokeLinePartsRough(ctx, conn, parts, conn.color)
  else strokeLineParts(ctx, parts, conn.color, conn.dashed)

  if (!conn.label || hideLabel) return
  const [mx, my] = connectorLabelPoint(conn)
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
      if (item.highlight) {
        // See-through marker: multiply keeps text and lines under it readable.
        ctx.save()
        ctx.globalAlpha = HIGHLIGHT_ALPHA
        ctx.globalCompositeOperation = 'multiply'
        ctx.fillStyle = item.color
        if (geom instanceof Path2D) ctx.fill(geom)
        ctx.restore()
        break
      }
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
      if (item.shape === 'line' || item.shape === 'arrow') {
        const { start, end } = shapeHeads(item)
        const parts = lineWithHeads(shapeLinePoints(item), start, end, shapeHeadLength(item.size))
        if (item.sketchy) strokeLinePartsRough(ctx, item, parts, item.color)
        else strokeLineParts(ctx, parts, item.color)
      } else if (item.sketchy) ctx.stroke(roughShapePath(item))
      else if (geom instanceof Path2D) ctx.stroke(geom)
      if (item.text && !hideText) drawShapeText(ctx, item)
      break
    case 'icon':
      drawIcon(ctx, item)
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
        const alpha = ctx.globalAlpha
        if (item.opacity !== undefined) ctx.globalAlpha = alpha * item.opacity
        const c = item.crop
        if (c) {
          const bw = bitmap.width
          const bh = bitmap.height
          ctx.drawImage(bitmap, c.x * bw, c.y * bh, c.w * bw, c.h * bh, item.x, item.y, item.width, item.height)
        } else {
          ctx.drawImage(bitmap, item.x, item.y, item.width, item.height)
        }
        ctx.globalAlpha = alpha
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
      ctx.font = cssFont(item.fontSize, item.bold)
      // 'middle' of each line box matches how the browser centers text in a CSS line-height,
      // so the canvas text lines up with the editing textarea.
      ctx.textBaseline = 'middle'
      const lh = item.fontSize * LINE_HEIGHT
      item.text.split('\n').forEach((line, i) => ctx.fillText(line, item.x, item.y + (i + 0.5) * lh))
      break
    }
  }
}
