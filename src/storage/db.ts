import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Camera, SceneItem } from '../engine/types'

/** Bump when the stored document shape changes, and migrate in `loadSketch`. */
export const FORMAT_VERSION = 1

export interface SketchDoc {
  id: string
  name: string
  version: number
  createdAt: number
  updatedAt: number
  items: SceneItem[]
  /** Last view, restored when the sketch is reopened. */
  camera?: Camera
}

/** Pixel data for an image item, stored once per unique image (id = content hash). */
export interface ImageAsset {
  id: string
  blob: Blob
  width: number
  height: number
  createdAt: number
}

/** Lightweight record for the gallery, so listing never loads full drawings. */
export interface SketchSummary {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  itemCount: number
  thumbnail: Blob | null
}

interface Schema extends DBSchema {
  sketches: { key: string; value: SketchDoc }
  summaries: { key: string; value: SketchSummary; indexes: { updatedAt: number } }
  assets: { key: string; value: ImageAsset }
}

export const DB_NAME = 'quick-sketch'
/** v1: sketches + summaries. v2: image assets. */
const DB_VERSION = 2
let dbPromise: Promise<IDBPDatabase<Schema>> | null = null

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    // Upgrades run in order from the user's current version; existing sketches are untouched.
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('sketches', { keyPath: 'id' })
        d.createObjectStore('summaries', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt')
      }
      if (oldVersion < 2) {
        d.createObjectStore('assets', { keyPath: 'id' })
      }
    },
  })
  return dbPromise
}

/** All sketches, most recently edited first. */
export async function listSketches(): Promise<SketchSummary[]> {
  const all = await (await db()).getAllFromIndex('summaries', 'updatedAt')
  return all.reverse()
}

export async function loadSketch(id: string): Promise<SketchDoc | undefined> {
  return (await db()).get('sketches', id)
}

/**
 * Save the document and its gallery summary atomically.
 * `thumbnail: undefined` keeps the previous thumbnail; `null` clears it.
 */
export async function saveSketch(doc: SketchDoc, thumbnail?: Blob | null): Promise<void> {
  const tx = (await db()).transaction(['sketches', 'summaries'], 'readwrite')
  const summaries = tx.objectStore('summaries')
  const prev = await summaries.get(doc.id)
  await Promise.all([
    tx.objectStore('sketches').put(doc),
    summaries.put({
      id: doc.id,
      name: doc.name,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      itemCount: doc.items.length,
      thumbnail: thumbnail === undefined ? (prev?.thumbnail ?? null) : thumbnail,
    }),
    tx.done,
  ])
}

/** Replace only the gallery thumbnail (no-op if the sketch was deleted meanwhile). */
export async function saveThumbnail(id: string, thumbnail: Blob | null): Promise<void> {
  const tx = (await db()).transaction('summaries', 'readwrite')
  const summary = await tx.store.get(id)
  await Promise.all([summary && tx.store.put({ ...summary, thumbnail }), tx.done])
}

export async function renameSketch(id: string, name: string): Promise<void> {
  const tx = (await db()).transaction(['sketches', 'summaries'], 'readwrite')
  const [doc, summary] = await Promise.all([tx.objectStore('sketches').get(id), tx.objectStore('summaries').get(id)])
  await Promise.all([
    doc && tx.objectStore('sketches').put({ ...doc, name }),
    summary && tx.objectStore('summaries').put({ ...summary, name }),
    tx.done,
  ])
}

export async function deleteSketch(id: string): Promise<void> {
  const tx = (await db()).transaction(['sketches', 'summaries'], 'readwrite')
  await Promise.all([tx.objectStore('sketches').delete(id), tx.objectStore('summaries').delete(id), tx.done])
}

export async function saveAsset(asset: ImageAsset): Promise<void> {
  const d = await db()
  // Same content → same id: storing it again is a no-op.
  if (await d.getKey('assets', asset.id)) return
  await d.put('assets', asset)
}

export async function loadAsset(id: string): Promise<ImageAsset | undefined> {
  return (await db()).get('assets', id)
}

/** Asset ids referenced by image items in these sketch documents. */
export function referencedAssetIds(docs: Iterable<Pick<SketchDoc, 'items'>>): Set<string> {
  const ids = new Set<string>()
  for (const doc of docs) for (const item of doc.items) if (item.type === 'image') ids.add(item.assetId)
  return ids
}

/**
 * Delete images no sketch uses any more. Only safe when no undo history could bring a
 * deleted image back — so it runs at startup, before anything has been edited.
 * Returns how many were removed.
 */
export async function collectUnusedAssets(keep: Iterable<string> = []): Promise<number> {
  const d = await db()
  const used = referencedAssetIds(await d.getAll('sketches'))
  for (const id of keep) used.add(id)
  const tx = d.transaction('assets', 'readwrite')
  let removed = 0
  for (const id of await tx.store.getAllKeys()) {
    if (!used.has(id)) {
      await tx.store.delete(id)
      removed++
    }
  }
  await tx.done
  return removed
}

const UNTITLED = /^Untitled (\d+)$/

/** "Untitled N" with N one higher than any existing untitled sketch. */
export function nextUntitledName(existing: Iterable<string>): string {
  let max = 0
  for (const name of existing) {
    const m = UNTITLED.exec(name)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `Untitled ${max + 1}`
}

export function isDefaultName(name: string): boolean {
  return UNTITLED.test(name)
}
