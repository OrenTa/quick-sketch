import type { Camera, Rect } from './types'

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function screenToWorld(cam: Camera, sx: number, sy: number): [number, number] {
  return [(sx - cam.x) / cam.zoom, (sy - cam.y) / cam.zoom]
}

export function worldToScreen(cam: Camera, wx: number, wy: number): [number, number] {
  return [wx * cam.zoom + cam.x, wy * cam.zoom + cam.y]
}

/** Zoom to `zoom` while keeping the world point under screen point (sx, sy) fixed. */
export function zoomAt(cam: Camera, sx: number, sy: number, zoom: number): Camera {
  const z = clampZoom(zoom)
  const [wx, wy] = screenToWorld(cam, sx, sy)
  return { x: sx - wx * z, y: sy - wy * z, zoom: z }
}

/** The world-space rectangle visible in a viewport of the given CSS-pixel size. */
export function visibleWorldRect(cam: Camera, width: number, height: number): Rect {
  const [minX, minY] = screenToWorld(cam, 0, 0)
  const [maxX, maxY] = screenToWorld(cam, width, height)
  return { minX, minY, maxX, maxY }
}

/** A camera that centers `rect` in the viewport with `padding` CSS px, never zooming in past 100%. */
export function fitRect(rect: Rect, width: number, height: number, padding: number): Camera {
  const rw = Math.max(rect.maxX - rect.minX, 1)
  const rh = Math.max(rect.maxY - rect.minY, 1)
  const availW = Math.max(width - padding * 2, 1)
  const availH = Math.max(height - padding * 2, 1)
  const zoom = clampZoom(Math.min(availW / rw, availH / rh, 1))
  const cx = (rect.minX + rect.maxX) / 2
  const cy = (rect.minY + rect.maxY) / 2
  return { x: width / 2 - cx * zoom, y: height / 2 - cy * zoom, zoom }
}
