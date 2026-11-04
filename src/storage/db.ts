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
}

const DB_NAME = 'quick-sketch'
let dbPromise: Promise<IDBPDatabase<Schema>> | null = null

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>(DB_NAME, 1, {
    upgrade(d) {
      d.createObjectStore('sketches', { keyPath: 'id' })
      d.createObjectStore('summaries', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt')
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
