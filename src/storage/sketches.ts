import { stampAssetIds } from './stamps'
import { newId } from '../engine/id'
import { create } from 'zustand'
import type { Engine } from '../engine/Engine'
import { canvasToBlob, renderToCanvas } from '../engine/export'
import { ensureImagesLoaded, imageRegistry } from '../engine/images'
import type { SceneItem } from '../engine/types'
import type { OpenedSketch } from './sketchFile'
import { buildWelcomeItems } from './welcome'
import {
  FORMAT_VERSION,
  collectUnusedAssets,
  loadAsset,
  deleteSketch,
  isDefaultName,
  listSketches,
  loadSketch,
  nextUntitledName,
  renameSketch,
  saveAsset,
  saveSketch,
  saveThumbnail,
  type SketchDoc,
  type SketchSummary,
} from './db'

const SAVE_DELAY_MS = 400
const THUMB_MAX_SIDE = 320
const LAST_OPEN_KEY = 'quick-sketch:last-open'

interface CurrentSketch {
  id: string
  name: string
  createdAt: number
}

interface SketchState {
  current: CurrentSketch | null
  summaries: SketchSummary[]
  galleryOpen: boolean
  /** Set when saving fails (e.g. storage full or blocked). */
  saveError: string | null
  setGalleryOpen(open: boolean): void
}

export const useSketchStore = create<SketchState>()((set) => ({
  current: null,
  summaries: [],
  galleryOpen: false,
  saveError: null,
  setGalleryOpen: (galleryOpen) => set({ galleryOpen }),
}))

function readLastOpen(): string | null {
  try {
    return localStorage.getItem(LAST_OPEN_KEY)
  } catch {
    return null
  }
}

function writeLastOpen(id: string): void {
  try {
    localStorage.setItem(LAST_OPEN_KEY, id)
  } catch {
    // Not critical: we fall back to the most recently edited sketch.
  }
}

async function makeThumbnail(items: readonly SceneItem[]): Promise<Blob | null> {
  await ensureImagesLoaded(items)
  const canvas = renderToCanvas(items, { format: 'png', scale: 1, padding: 16, maxSide: THUMB_MAX_SIDE })
  return canvas ? canvasToBlob(canvas, 'png') : null
}

/** Make sure a focused text editor commits before we save or switch documents. */
function commitActiveEdit(): void {
  const el = document.activeElement
  if (el instanceof HTMLTextAreaElement) el.blur()
}

/**
 * Connects the Engine to IndexedDB: debounced autosave of content and view,
 * thumbnails for the gallery, and open / new / rename / delete.
 */
export class SketchManager {
  private timer: ReturnType<typeof setTimeout> | undefined
  private dirty = false
  private itemsDirty = false
  private loading = false
  private disposed = false
  /** Saves run strictly one after another. */
  private chain: Promise<void> = Promise.resolve()

  constructor(private engine: Engine) {
    imageRegistry.loader = async (id) => (await loadAsset(id))?.blob
  }

  private get state() {
    return useSketchStore.getState()
  }

  /** Open the last sketch (or the most recent, or a fresh one). */
  async init(): Promise<void> {
    // Nothing has been edited yet, so no undo history can need a deleted picture: safe to clean up.
    await collectUnusedAssets(stampAssetIds()).catch((err: unknown) => console.error('Image cleanup failed', err))
    const summaries = await listSketches()
    if (this.disposed) return
    useSketchStore.setState({ summaries })
    const lastId = readLastOpen()
    const doc = (lastId && (await loadSketch(lastId))) || (summaries[0] && (await loadSketch(summaries[0].id)))
    if (this.disposed) return
    if (doc) this.apply(doc)
    else if (summaries.length === 0) await this.openWelcome() // first launch
    else await this.createNew()
  }

  /** Add a fresh copy of the Welcome sketch and open it, zoomed to fit. */
  async openWelcome(): Promise<void> {
    await this.importSketch({ name: 'Welcome', items: buildWelcomeItems(), assets: [], skipped: 0 })
    this.engine.fitToContent()
  }

  /** Stop reacting to the engine (it is being destroyed). Pending changes are flushed first. */
  dispose(): Promise<void> {
    const done = this.flush()
    this.disposed = true
    return done
  }

  /** Called by the Engine on every change. */
  markDirty(kind: 'items' | 'camera'): void {
    if (this.loading || this.disposed || !this.state.current) return
    this.dirty = true
    if (kind === 'items') this.itemsDirty = true
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS)
  }

  /** Write pending changes now. Resolves when all queued saves have finished. */
  flush(): Promise<void> {
    clearTimeout(this.timer)
    const current = this.state.current
    if (!this.dirty || !current) return this.chain

    // Snapshot synchronously so later edits can't leak into this save.
    const items = [...this.engine.scene.getItems()]
    const doc: SketchDoc = {
      id: current.id,
      name: current.name,
      version: FORMAT_VERSION,
      createdAt: current.createdAt,
      updatedAt: Date.now(),
      items,
      camera: { ...this.engine.getCamera() },
    }
    const withThumb = this.itemsDirty
    this.dirty = false
    this.itemsDirty = false

    this.chain = this.chain
      .then(async () => {
        // The drawing itself goes to disk first; the thumbnail (PNG encoding can take a while) follows.
        await saveSketch(doc)
        if (this.state.saveError) useSketchStore.setState({ saveError: null })
        if (withThumb) {
          await saveThumbnail(doc.id, await makeThumbnail(items))
          await this.refreshList()
        }
      })
      .catch((err: unknown) => {
        console.error('Autosave failed', err)
        useSketchStore.setState({ saveError: 'Could not save — changes are only in this tab' })
      })
    return this.chain
  }

  async open(id: string): Promise<void> {
    if (id === this.state.current?.id) {
      this.state.setGalleryOpen(false)
      return
    }
    await this.leaveCurrent()
    const doc = await loadSketch(id)
    if (doc) this.apply(doc)
    else await this.createNew()
    await this.refreshList()
    this.state.setGalleryOpen(false)
  }

  async createNew(): Promise<void> {
    const cur = this.state.current
    // Already on a blank sketch: just use it.
    if (cur && this.engine.scene.getItems().length === 0) {
      this.state.setGalleryOpen(false)
      return
    }
    await this.leaveCurrent()
    const now = Date.now()
    const summaries = await listSketches()
    const doc: SketchDoc = {
      id: newId(),
      name: nextUntitledName(summaries.map((s) => s.name)),
      version: FORMAT_VERSION,
      createdAt: now,
      updatedAt: now,
      items: [],
    }
    await saveSketch(doc, null)
    this.apply(doc)
    await this.refreshList()
    this.state.setGalleryOpen(false)
  }

  /** Open a sketch from a file as a new sketch in the gallery (its pictures are stored first). */
  async importSketch(opened: OpenedSketch): Promise<void> {
    for (const asset of opened.assets) await saveAsset(asset)
    await this.leaveCurrent()
    const now = Date.now()
    const doc: SketchDoc = {
      id: newId(),
      name: opened.name,
      version: FORMAT_VERSION,
      createdAt: now,
      updatedAt: now,
      items: opened.items,
      camera: opened.camera,
    }
    await saveSketch(doc, null)
    this.apply(doc)
    await this.refreshList()
    this.state.setGalleryOpen(false)
  }

  async rename(id: string, name: string): Promise<void> {
    const trimmed = name.trim()
    if (!trimmed) return
    await this.chain // don't race an in-flight save that carries the old name
    await renameSketch(id, trimmed)
    const cur = this.state.current
    if (cur?.id === id) useSketchStore.setState({ current: { ...cur, name: trimmed } })
    await this.refreshList()
  }

  async remove(id: string): Promise<void> {
    await this.flush()
    await deleteSketch(id)
    if (this.state.current?.id === id) {
      useSketchStore.setState({ current: null })
      const rest = await listSketches()
      const next = rest[0] && (await loadSketch(rest[0].id))
      if (next) this.apply(next)
      else await this.createNew()
    }
    await this.refreshList()
  }

  private async leaveCurrent(): Promise<void> {
    commitActiveEdit()
    await this.flush()
    // Don't leave empty, never-renamed sketches lying around in the gallery.
    const cur = this.state.current
    if (cur && this.engine.scene.getItems().length === 0 && isDefaultName(cur.name)) {
      await deleteSketch(cur.id)
    }
  }

  private apply(doc: SketchDoc): void {
    this.loading = true
    try {
      this.engine.loadDocument(doc.items, doc.camera)
    } finally {
      this.loading = false
    }
    this.dirty = false
    this.itemsDirty = false
    useSketchStore.setState({ current: { id: doc.id, name: doc.name, createdAt: doc.createdAt } })
    writeLastOpen(doc.id)
    this.ensureThumbnail(doc)
  }

  /** Backfill a thumbnail that never got written (e.g. the tab closed mid-save). */
  private ensureThumbnail(doc: SketchDoc): void {
    if (doc.items.length === 0) return
    const summary = this.state.summaries.find((s) => s.id === doc.id)
    if (summary?.thumbnail) return
    this.chain = this.chain
      .then(async () => {
        await saveThumbnail(doc.id, await makeThumbnail(doc.items))
        await this.refreshList()
      })
      .catch((err: unknown) => console.error('Thumbnail failed', err))
  }

  private async refreshList(): Promise<void> {
    useSketchStore.setState({ summaries: await listSketches() })
  }
}
