import { curveGeometry, curveLineWidth, rainbowColor, type Pt } from './curves'
import { arrowHead } from './geometry'
import { imageRegistry } from './images'
import { buildStrokePath } from './strokePath'
import type { CurveItem, SceneItem, ShapeItem } from './types'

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
    case 'text':
    case 'image':
      return null
  }
}

/** Draw one item in world coordinates (the caller sets the camera transform). */
export function drawItem(ctx: CanvasRenderingContext2D, item: SceneItem, geom: Geometry): void {
  switch (item.type) {
    case 'stroke':
      ctx.fillStyle = item.color
      if (geom instanceof Path2D) ctx.fill(geom)
      break
    case 'shape':
      ctx.strokeStyle = item.color
      ctx.lineWidth = item.size
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (geom instanceof Path2D) ctx.stroke(geom)
      break
    case 'curve':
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
