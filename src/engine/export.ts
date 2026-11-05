import { buildItemGeometry, drawItem } from './draw'
import { itemBounds, rectsIntersect, unionRects } from './geometry'
import { ensureImagesLoaded } from './images'
import type { Rect, SceneItem } from './types'

export type ImageFormat = 'png' | 'jpeg'

export interface ExportOptions {
  format: ImageFormat
  /** PNG only. JPG has no alpha channel and always gets a white background. */
  transparent?: boolean
  /** Pixel density (2 = retina-sharp). */
  scale?: number
  /** Margin around the drawing, in world units. */
  padding?: number
  /** Cap the output's longest side in pixels (thumbnails). */
  maxSide?: number
  /** Render exactly this world-space area (no padding) instead of cropping to the content. */
  region?: Rect
}

const MAX_SIDE = 8192 // stay under browser canvas size limits

/** Render items to a canvas cropped to their bounds. Returns null if there is nothing to export. */
export function renderToCanvas(items: readonly SceneItem[], opts: ExportOptions): HTMLCanvasElement | null {
  let bounds: Rect | null
  let padding: number
  if (opts.region) {
    const region = opts.region
    if (!items.some((i) => rectsIntersect(itemBounds(i), region))) return null
    bounds = region
    padding = 0
  } else {
    bounds = unionRects(items.map(itemBounds))
    padding = opts.padding ?? 32
  }
  if (!bounds) return null
  const w = bounds.maxX - bounds.minX + padding * 2
  const h = bounds.maxY - bounds.minY + padding * 2
  const maxSide = Math.min(opts.maxSide ?? MAX_SIDE, MAX_SIDE)
  const scale = Math.min(opts.scale ?? 2, maxSide / w, maxSide / h)

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')!

  const transparent = opts.format === 'png' && opts.transparent
  if (!transparent) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.setTransform(scale, 0, 0, scale, (padding - bounds.minX) * scale, (padding - bounds.minY) * scale)
  for (const item of items) drawItem(ctx, item, buildItemGeometry(item))
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement, format: ImageFormat): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), `image/${format}`, 0.92),
  )
}

/** File name for a download: the sketch's name if given, otherwise a timestamp. */
export function exportFileName(format: ImageFormat, baseName?: string, date = new Date()): string {
  const ext = format === 'jpeg' ? 'jpg' : 'png'
  const safe = baseName?.replace(/[\\/:*?"<>|]+/g, '-').trim()
  if (safe) return `${safe}.${ext}`
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `sketch-${stamp}.${ext}`
}

/** Render and download the drawing. Resolves false if the canvas is empty. */
export async function downloadImage(
  items: readonly SceneItem[],
  opts: ExportOptions,
  baseName?: string,
): Promise<boolean> {
  await ensureImagesLoaded(items)
  const canvas = renderToCanvas(items, opts)
  if (!canvas) return false
  const blob = await canvasToBlob(canvas, opts.format)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = exportFileName(opts.format, baseName)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return true
}
