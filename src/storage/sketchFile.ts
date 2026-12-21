import { ICON_KINDS } from '../engine/lineIcons'
import type { Camera, SceneItem } from '../engine/types'
import { loadAsset, type ImageAsset } from './db'

/**
 * Sketch files: a whole sketch (drawing, view and pictures) as one JSON file, so it can be
 * saved anywhere, sent to someone, and opened again later to keep editing.
 */

export const FILE_FORMAT = 'quick-sketch'
export const FILE_VERSION = 1
export const FILE_EXT = 'quicksketch'

interface FileAsset {
  mime: string
  width: number
  height: number
  /** base64 of the picture bytes. */
  data: string
}

export interface SketchFile {
  format: typeof FILE_FORMAT
  version: number
  name: string
  savedAt: string
  camera?: Camera
  items: SceneItem[]
  assets: Record<string, FileAsset>
}

/** What opening a sketch file gives back: ready to be stored as a new sketch. */
export interface OpenedSketch {
  name: string
  camera?: Camera
  items: SceneItem[]
  assets: ImageAsset[]
  /** Items in the file that could not be understood and were left out. */
  skipped: number
}

export class SketchFileError extends Error {}

// ---- base64 --------------------------------------------------------------------------

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function base64ToBlob(data: string, mime: string): Blob {
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

// ---- writing -------------------------------------------------------------------------

/** Build the file contents for a sketch, pulling the pictures it uses out of storage. */
export async function buildSketchFile(
  name: string,
  items: readonly SceneItem[],
  camera?: Camera,
  getAsset: (id: string) => Promise<ImageAsset | undefined> = loadAsset,
): Promise<SketchFile> {
  const assets: Record<string, FileAsset> = {}
  for (const item of items) {
    if (item.type !== 'image' || assets[item.assetId]) continue
    const asset = await getAsset(item.assetId)
    if (!asset) continue // a missing picture just shows as a placeholder, like in the app
    assets[item.assetId] = {
      mime: asset.blob.type || 'image/png',
      width: asset.width,
      height: asset.height,
      data: await blobToBase64(asset.blob),
    }
  }
  return { format: FILE_FORMAT, version: FILE_VERSION, name, savedAt: new Date().toISOString(), camera, items: [...items], assets }
}

export function serializeSketchFile(file: SketchFile): string {
  return JSON.stringify(file)
}

/** File name for saving: the sketch's name with characters that file systems dislike replaced. */
export function sketchFileName(name: string): string {
  const safe = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'sketch'
  return `${safe}.${FILE_EXT}`
}

// ---- reading -------------------------------------------------------------------------

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const str = (v: unknown): v is string => typeof v === 'string'
const nums = (o: Record<string, unknown>, keys: string[]) => keys.every((k) => num(o[k]))
const isPoints = (v: unknown, width: number) =>
  Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length >= width && p.slice(0, width).every(num))
const isEnd = (v: unknown) =>
  typeof v === 'object' && v !== null && (('nodeId' in v && str((v as { nodeId: unknown }).nodeId)) || nums(v as Record<string, unknown>, ['x', 'y']))

/** Is this a well-formed scene item? Keeps a damaged file from crashing the renderer. */
export function isValidItem(raw: unknown): raw is SceneItem {
  if (typeof raw !== 'object' || raw === null) return false
  const o = raw as Record<string, unknown>
  if (!str(o.id) || !str(o.type)) return false
  switch (o.type) {
    case 'stroke':
      return nums(o, ['size']) && isPoints(o.points, 3)
    case 'shape':
      return ['line', 'arrow', 'rect', 'ellipse'].includes(o.shape as string) && nums(o, ['size', 'x1', 'y1', 'x2', 'y2']) && (o.text === undefined || str(o.text))
    case 'text':
      return str(o.text) && nums(o, ['x', 'y', 'fontSize', 'width', 'height'])
    case 'curve':
      return str(o.family) && typeof o.params === 'object' && o.params !== null && nums(o, ['size', 'cx', 'cy', 'rx', 'ry'])
    case 'image':
      return str(o.assetId) && nums(o, ['x', 'y', 'width', 'height'])
    case 'node':
      return ['process', 'decision', 'terminal', 'sticky'].includes(o.shape as string) && str(o.text) && nums(o, ['x', 'y', 'width', 'height', 'size'])
    case 'connector':
      return isPoints(o.points, 2) && isEnd(o.from) && isEnd(o.to) && nums(o, ['size']) && str(o.label)
    case 'icon':
      return (ICON_KINDS as readonly string[]).includes(o.icon as string) && nums(o, ['x', 'y', 'width', 'height', 'size'])
    default:
      return false
  }
}

/** Parse and check a sketch file's text. Throws SketchFileError with a message fit to show the user. */
export function parseSketchFile(text: string): OpenedSketch {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new SketchFileError("That file isn't a Quick Sketch file")
  }
  const f = raw as Partial<SketchFile> | null
  if (!f || typeof f !== 'object' || f.format !== FILE_FORMAT || !Array.isArray(f.items)) {
    throw new SketchFileError("That file isn't a Quick Sketch file")
  }
  if (!num(f.version) || f.version > FILE_VERSION) {
    throw new SketchFileError('That sketch was saved by a newer version of Quick Sketch — please update the app')
  }
  const items = f.items.filter(isValidItem)
  const assets: ImageAsset[] = []
  for (const [id, a] of Object.entries(f.assets ?? {})) {
    if (!a || !str(a.data) || !str(a.mime) || !num(a.width) || !num(a.height)) continue
    try {
      assets.push({ id, blob: base64ToBlob(a.data, a.mime), width: a.width, height: a.height, createdAt: Date.now() })
    } catch {
      // Damaged picture data: that image will show as a placeholder.
    }
  }
  const cam = f.camera
  const camera = cam && nums(cam as unknown as Record<string, unknown>, ['x', 'y', 'zoom']) && cam.zoom > 0 ? cam : undefined
  return {
    name: str(f.name) && f.name.trim() ? f.name.trim() : 'Opened sketch',
    camera,
    items,
    assets,
    skipped: f.items.length - items.length,
  }
}
