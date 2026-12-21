import { create } from 'zustand'
import { renderToCanvas } from '../engine/export'
import { newId } from '../engine/id'
import { ensureImagesLoaded } from '../engine/images'
import { isValidItem } from './sketchFile'
import type { SceneItem } from '../engine/types'

/**
 * Stamps: groups of items the user saved from a selection to add again in any sketch.
 * Kept in this browser's localStorage (items are small; pictures stay in the shared image
 * store, which keeps any picture a stamp uses — see `stampAssetIds`).
 */
export interface Stamp {
  id: string
  items: SceneItem[]
  /** Small PNG preview (data URL). */
  thumb: string
  createdAt: number
}

const KEY = 'quick-sketch:stamps'
export const MAX_STAMPS = 40

function read(): Stamp[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw.flatMap((s: Partial<Stamp>) => {
      if (!s || typeof s.id !== 'string' || typeof s.thumb !== 'string' || !Array.isArray(s.items)) return []
      const items = s.items.filter(isValidItem)
      return items.length ? [{ id: s.id, thumb: s.thumb, items, createdAt: Number(s.createdAt) || 0 }] : []
    })
  } catch {
    return []
  }
}

function write(stamps: Stamp[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(stamps))
    return true
  } catch {
    return false // storage full
  }
}

interface StampState {
  stamps: Stamp[]
  /** Save these items as a new stamp (newest first). False if it couldn't be stored. */
  add(items: readonly SceneItem[]): Promise<boolean>
  remove(id: string): void
}

export const useStampStore = create<StampState>((set, get) => ({
  stamps: read(),
  async add(items) {
    if (!items.length) return false
    await ensureImagesLoaded(items)
    const canvas = renderToCanvas(items, { format: 'png', transparent: true, padding: 8, maxSide: 160 })
    if (!canvas) return false
    const stamp: Stamp = { id: newId(), items: [...items], thumb: canvas.toDataURL('image/png'), createdAt: Date.now() }
    const next = [stamp, ...get().stamps].slice(0, MAX_STAMPS)
    if (!write(next)) return false
    set({ stamps: next })
    return true
  },
  remove(id) {
    const next = get().stamps.filter((s) => s.id !== id)
    write(next)
    set({ stamps: next })
  },
}))

/** Pictures used by saved stamps (kept by the startup image cleanup). */
export function stampAssetIds(): Set<string> {
  const ids = new Set<string>()
  for (const s of read()) for (const i of s.items) if (i.type === 'image') ids.add(i.assetId)
  return ids
}
