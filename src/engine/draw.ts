import { arrowHead } from './geometry'
import { buildStrokePath } from './strokePath'
import type { SceneItem, ShapeItem } from './types'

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

/** Geometry to cache for an item. `complete: false` is for an in-progress pen stroke. */
export function buildItemPath(item: SceneItem, complete = true): Path2D | null {
  if (item.type === 'stroke') return buildStrokePath(item, complete)
  if (item.type === 'shape') return buildShapePath(item)
  return null
}

/** Draw one item in world coordinates (the caller sets the camera transform). */
export function drawItem(ctx: CanvasRenderingContext2D, item: SceneItem, path: Path2D | null): void {
  switch (item.type) {
    case 'stroke':
      ctx.fillStyle = item.color
      if (path) ctx.fill(path)
      break
    case 'shape':
      ctx.strokeStyle = item.color
      ctx.lineWidth = item.size
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (path) ctx.stroke(path)
      break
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
