import { newId } from './id'
import type { SceneItem } from './types'

/** Pasted images larger than this on their long side are scaled down. */
export const MAX_IMAGE_SIDE = 4096

/**
 * Decoded images by asset id, shared by the canvas, exports and thumbnails.
 * Drawing is synchronous, so `get` returns what is ready now and starts loading what isn't;
 * listeners are told when an image finishes loading so the canvas can repaint.
 */
class ImageRegistry {
  private bitmaps = new Map<string, ImageBitmap>()
  private pending = new Map<string, Promise<ImageBitmap | null>>()
  private failed = new Set<string>()
  private listeners = new Set<() => void>()
  /** Fetches an asset's bytes from storage (set by the storage layer). */
  loader: ((id: string) => Promise<Blob | undefined>) | null = null

  /** The decoded image if ready; otherwise starts loading it and returns null. */
  get(id: string): ImageBitmap | null {
    const bmp = this.bitmaps.get(id)
    if (bmp) return bmp
    void this.load(id)
    return null
  }

  isReady(id: string): boolean {
    return this.bitmaps.has(id)
  }

  load(id: string): Promise<ImageBitmap | null> {
    const ready = this.bitmaps.get(id)
    if (ready) return Promise.resolve(ready)
    if (this.failed.has(id) || !this.loader) return Promise.resolve(null)
    let p = this.pending.get(id)
    if (!p) {
      p = this.loader(id)
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bmp) => {
          this.pending.delete(id)
          if (bmp) {
            this.bitmaps.set(id, bmp)
            this.listeners.forEach((fn) => fn())
          } else {
            this.failed.add(id)
          }
          return bmp
        })
        .catch((err: unknown) => {
          console.error('Could not load image', id, err)
          this.pending.delete(id)
          this.failed.add(id)
          return null
        })
      this.pending.set(id, p)
    }
    return p
  }

  /** Register an image we already decoded (just pasted). */
  put(id: string, bitmap: ImageBitmap): void {
    this.failed.delete(id)
    if (!this.bitmaps.has(id)) this.bitmaps.set(id, bitmap)
  }

  /** Free decoded images not in `ids` (called when switching sketches). */
  retainOnly(ids: Set<string>): void {
    for (const [id, bmp] of this.bitmaps) {
      if (!ids.has(id)) {
        bmp.close()
        this.bitmaps.delete(id)
      }
    }
  }

  onLoad(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
}

export const imageRegistry = new ImageRegistry()

export function imageAssetIds(items: readonly SceneItem[]): Set<string> {
  const ids = new Set<string>()
  for (const item of items) if (item.type === 'image') ids.add(item.assetId)
  return ids
}

/** Wait until every image used by `items` is decoded (before exporting or making thumbnails). */
export async function ensureImagesLoaded(items: readonly SceneItem[]): Promise<void> {
  await Promise.all([...imageAssetIds(items)].map((id) => imageRegistry.load(id)))
}

export function allImagesReady(items: readonly SceneItem[]): boolean {
  return [...imageAssetIds(items)].every((id) => imageRegistry.isReady(id))
}

export interface PreparedImage {
  id: string
  blob: Blob
  bitmap: ImageBitmap
  width: number
  height: number
}

/**
 * Decode a pasted/dropped image, scale it down if it is huge, and give it a content-hash id
 * (so pasting the same picture twice stores it once). Throws if the format can't be decoded.
 */
export async function prepareImage(source: Blob): Promise<PreparedImage> {
  let blob = source
  let bitmap = await createImageBitmap(blob)
  const long = Math.max(bitmap.width, bitmap.height)
  if (long > MAX_IMAGE_SIDE) {
    const scale = MAX_IMAGE_SIDE / long
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const type = source.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not resize image'))), type, 0.9),
    )
    bitmap = await createImageBitmap(blob)
  }
  return { id: await contentId(blob), blob, bitmap, width: bitmap.width, height: bitmap.height }
}

/** SHA-256 of the bytes; falls back to a random id where SubtleCrypto is unavailable. */
async function contentId(blob: Blob): Promise<string> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return newId()
  }
}
