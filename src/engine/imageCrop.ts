import type { ImageItem, Rect } from './types'

/**
 * Crop a picture to the part of it inside `area` (world units). The item keeps showing the
 * picture at the same scale: its box shrinks to the overlap and `crop` remembers which part
 * of the full picture is visible. Null when the area misses the picture (or barely touches it).
 */
export function cropImage(item: ImageItem, area: Rect, minSize = 2): ImageItem | null {
  const minX = Math.max(area.minX, item.x)
  const minY = Math.max(area.minY, item.y)
  const maxX = Math.min(area.maxX, item.x + item.width)
  const maxY = Math.min(area.maxY, item.y + item.height)
  if (maxX - minX < minSize || maxY - minY < minSize) return null
  const c = item.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const fx = (v: number) => c.x + ((v - item.x) / item.width) * c.w
  const fy = (v: number) => c.y + ((v - item.y) / item.height) * c.h
  return {
    ...item,
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    crop: { x: fx(minX), y: fy(minY), w: fx(maxX) - fx(minX), h: fy(maxY) - fy(minY) },
  }
}

/** Undo every crop: the whole picture again, at the same scale, placed where it was. */
export function uncropImage(item: ImageItem): ImageItem {
  const c = item.crop
  if (!c) return item
  const { crop: _crop, ...rest } = item
  const width = item.width / c.w
  const height = item.height / c.h
  return { ...rest, x: item.x - c.x * width, y: item.y - c.y * height, width, height }
}

/** Opacity limits for pictures: never fully invisible. */
export function clampOpacity(v: number): number {
  return Math.min(1, Math.max(0.05, v))
}
