import { newId } from './id'
import { fitRect, screenToWorld, worldToScreen, zoomAt } from './camera'
import { CURVES, curveGeometry, type CurveParams } from './curves'
import { LINE_HEIGHT, fontSizeFor, measureText } from './draw'
import {
  constrainShapeEnd,
  itemBounds,
  itemHitTest,
  itemSelectHit,
  pointInRect,
  rectContains,
  rectFromPoints,
  rectsIntersect,
  unionRects,
} from './geometry'
import { imageAssetIds, imageRegistry } from './images'
import { isTypingTarget } from './keys'
import { HANDLE_SIZE, Renderer } from './renderer'
import { Scene } from './scene'
import { IDENTITY, isIdentity, scaleAbout, transformItem, translation, type Affine } from './transform'
import {
  isShapeTool,
  type Camera,
  type CurveFamily,
  type CurveItem,
  type ImageItem,
  type Rect,
  type SceneItem,
  type ShapeItem,
  type StrokeItem,
  type TextItem,
  type Tool,
} from './types'

export interface EngineState {
  canUndo: boolean
  canRedo: boolean
  zoom: number
  selectionCount: number
  /** The selected item when exactly one curve is selected (drives the curve settings panel). */
  selectedCurve: CurveItem | null
}

/** Where and how the UI should show the text-editing overlay. */
export interface TextEditState {
  id: string
  text: string
  color: string
  fontSize: number
  /** Top-left of the text box in CSS pixels, relative to the canvas. */
  screenX: number
  screenY: number
  zoom: number
}

export interface EngineHooks {
  getBrush(): { color: string; size: number }
  onStateChange(state: EngineState): void
  onTextEdit(edit: TextEditState | null): void
  /** Ask the UI to switch tools (e.g. ⌘A switches to Select). */
  onRequestTool(tool: Tool): void
  /** The document changed: 'items' for content, 'camera' for pan/zoom. Used for autosave. */
  onDocumentChange?(kind: 'items' | 'camera'): void
  /** Sound played while a curve draws itself (driven by the pen tip's speed). */
  revealSound?: {
    start(): void
    move(intensity: number): void
    stop(): void
  }
}

/** Style change applied to the current selection from the toolbar. */
export interface StyleChange {
  color?: string
  /** Brush size: line width for strokes/shapes, mapped to font size for text. */
  size?: number
}

/** Safari-only pinch events (not in the TS DOM lib). */
interface GestureEvent extends UIEvent {
  scale: number
  clientX: number
  clientY: number
}

type Draft =
  | { pointerId: number; startTime: number; item: StrokeItem }
  | { pointerId: number; startTime: number; item: ShapeItem }

const FIT_PADDING = 48
const ERASER_RADIUS_PX = 10
/** Shapes smaller than this on screen are treated as accidental clicks and dropped. */
const MIN_SHAPE_PX = 3
/** Click tolerance for selecting thin lines, in CSS px. */
const SELECT_SLOP_PX = 6
/** Visual gap between items and the selection outline, in CSS px. */
const SELECTION_PAD_PX = 6
const MIN_SCALE = 0.05
/** New curves fill this fraction of the shorter viewport side. */
const CURVE_VIEW_FRACTION = 0.62
const DUPLICATE_OFFSET_PX = 16

type Corner = 'nw' | 'ne' | 'sw' | 'se'

type SelectGesture =
  | { kind: 'move'; pointerId: number; start: [number, number]; items: SceneItem[]; m: Affine; clickedId: string | null }
  | {
      kind: 'resize'
      pointerId: number
      anchor: [number, number]
      corner: [number, number]
      items: SceneItem[]
      m: Affine
      /** Keep aspect ratio regardless of Shift (selections containing text). */
      forceUniform: boolean
    }
  | { kind: 'marquee'; pointerId: number; start: [number, number]; end: [number, number]; base: Set<string> }

/**
 * Owns the canvas: input handling, camera, and render scheduling.
 * Deliberately outside React so pointer input never waits on a React render.
 */
export class Engine {
  readonly scene = new Scene()
  private camera: Camera = { x: 0, y: 0, zoom: 1 }
  private renderer: Renderer
  private width = 0
  private height = 0
  private left = 0
  private top = 0

  private tool: Tool = 'pen'
  private draft: Draft | null = null
  private erasing: { pointerId: number; ids: Set<string>; last: [number, number] } | null = null
  private editing: { item: TextItem; isNew: boolean } | null = null
  private selected = new Set<string>()
  private selecting: SelectGesture | null = null
  /** A curve currently "drawing itself". It is already in the scene; this only animates it. */
  private reveal: {
    item: CurveItem
    start: number
    duration: number
    /** Cumulative path length at each point (normalized units), for pen-speed → sound. */
    cumLength: Float64Array
    lastIndex: number
    lastTime: number
  } | null = null
  private capture: {
    onDone: (area: Rect | null) => void
    drag: { pointerId: number; start: [number, number]; end: [number, number] } | null
  } | null = null
  private panning: { pointerId: number; lastX: number; lastY: number } | null = null
  private hover: [number, number] | null = null
  private spaceDown = false
  private gesture: { startZoom: number } | null = null

  /** When true, keyboard shortcuts are ignored (e.g. a modal is open). */
  inputSuspended = false
  private committedDirty = true
  private frame = 0
  private disposers: Array<() => void> = []

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: EngineHooks,
  ) {
    this.renderer = new Renderer(canvas)
    this.scene.onChange = () => {
      // Stop animating a curve that was undone, edited or erased.
      if (this.reveal && !this.scene.getItems().includes(this.reveal.item)) this.endReveal()
      // Undo/redo/erase can remove selected items; drop ids that no longer exist.
      if (this.selected.size > 0) {
        const alive = new Set(this.scene.getItems().map((i) => i.id))
        for (const id of this.selected) if (!alive.has(id)) this.selected.delete(id)
      }
      this.committedDirty = true
      this.requestRender()
      this.emitState()
      this.hooks.onDocumentChange?.('items')
    }

    // Repaint when an image finishes loading.
    this.disposers.push(
      imageRegistry.onLoad(() => {
        this.committedDirty = true
        this.requestRender()
      }),
    )

    const ro = new ResizeObserver(() => this.resize())
    ro.observe(canvas)
    this.disposers.push(() => ro.disconnect())

    this.listen(canvas, 'pointerdown', this.onPointerDown)
    this.listen(canvas, 'pointermove', this.onPointerMove)
    this.listen(canvas, 'pointerup', this.onPointerUp)
    this.listen(canvas, 'pointercancel', this.onPointerUp)
    this.listen(canvas, 'pointerleave', this.onPointerLeave)
    this.listen(canvas, 'dblclick', this.onDoubleClick)
    this.listen(canvas, 'wheel', this.onWheel, { passive: false })
    this.listen(canvas, 'gesturestart', this.onGestureStart)
    this.listen(canvas, 'gesturechange', this.onGestureChange)
    this.listen(canvas, 'gestureend', this.onGestureEnd)
    this.listen(canvas, 'contextmenu', (e) => e.preventDefault())
    this.listen(window, 'keydown', this.onKeyDown)
    this.listen(window, 'keyup', this.onKeyUp)
    this.listen(window, 'blur', this.onBlur)

    this.resize()
    this.updateCursor()
    this.emitState()
  }

  destroy(): void {
    this.endReveal()
    cancelAnimationFrame(this.frame)
    for (const d of this.disposers) d()
    this.disposers = []
    this.scene.onChange = null
  }

  // ---- public commands -------------------------------------------------------

  setTool(tool: Tool): void {
    this.tool = tool
    if (tool !== 'select') this.setSelection([])
    this.updateCursor()
  }

  // ---- math curves -------------------------------------------------------------

  /** Add a curve in the middle of the view, select it, and animate it drawing itself. */
  addCurve(family: CurveFamily, params: CurveParams, rainbow: boolean): void {
    this.finishReveal()
    if (this.busy) return
    const { color, size } = this.hooks.getBrush()
    const [cx, cy] = screenToWorld(this.camera, this.width / 2, this.height / 2)
    const half = (Math.min(this.width, this.height) * CURVE_VIEW_FRACTION) / 2 / this.camera.zoom
    const item: CurveItem = { id: newId(), type: 'curve', family, params, rainbow, color, size, cx, cy, rx: half, ry: half }
    this.scene.addItem(item)
    this.hooks.onRequestTool('select')
    this.tool = 'select'
    this.setSelection([item.id])
    this.updateCursor()
    this.startReveal(item)
  }

  /**
   * Change a curve's recipe. Pass the same `coalesceKey` for a continuous gesture
   * (one slider drag) so it becomes a single undo step.
   */
  updateCurve(
    id: string,
    patch: { params?: CurveParams; rainbow?: boolean },
    coalesceKey?: string,
  ): CurveItem | null {
    const item = this.scene.getItems().find((i) => i.id === id)
    if (item?.type !== 'curve') return null
    this.finishReveal()
    const next: CurveItem = {
      ...item,
      ...(patch.rainbow !== undefined && { rainbow: patch.rainbow }),
      params: patch.params ? { ...item.params, ...patch.params } : item.params,
    }
    this.scene.updateItems([next], { coalesceKey })
    return next
  }

  /** New random settings for the curve, then watch it draw again. */
  randomizeCurve(id: string): void {
    const item = this.scene.getItems().find((i) => i.id === id)
    if (item?.type !== 'curve') return
    const next = this.updateCurve(id, { params: CURVES[item.family].random() })
    if (next) this.startReveal(next)
  }

  /** Animate an existing curve drawing itself again. */
  replayCurve(id: string): void {
    const item = this.scene.getItems().find((i) => i.id === id)
    if (item?.type === 'curve') this.startReveal(item)
  }

  private startReveal(item: CurveItem): void {
    const pts = curveGeometry(item.family, item.params).points
    const n = pts.length
    // Longer curves get a little more time, within 1.4–3.5 s.
    const duration = Math.min(3500, Math.max(1400, 900 + n * 0.3))
    // Path length up to each point; pen lifts (BREAK) add nothing, so the sound pauses there.
    const cumLength = new Float64Array(n)
    for (let i = 1; i < n; i++) {
      const [ax, ay] = pts[i - 1]
      const [bx, by] = pts[i]
      const seg = Number.isNaN(ax) || Number.isNaN(bx) ? 0 : Math.hypot((bx - ax) * item.rx, (by - ay) * item.ry)
      cumLength[i] = cumLength[i - 1] + seg
    }
    const now = performance.now()
    const wasRunning = this.reveal !== null
    this.reveal = { item, start: now, duration, cumLength, lastIndex: 0, lastTime: now }
    if (!wasRunning) this.hooks.revealSound?.start()
    this.committedDirty = true
    this.requestRender()
  }

  /** Jump to the end of a running animation (any interaction does this). */
  private finishReveal(): void {
    if (!this.reveal) return
    this.endReveal()
    this.committedDirty = true
    this.requestRender()
  }

  private endReveal(): void {
    if (!this.reveal) return
    this.reveal = null
    this.hooks.revealSound?.stop()
  }

  /** Feed the pen tip's current speed (relative to its average) to the sound. */
  private updateRevealSound(progress: number): void {
    const r = this.reveal
    const sound = this.hooks.revealSound
    if (!r || !sound) return
    const now = performance.now()
    const n = r.cumLength.length
    const index = Math.min(n - 1, Math.floor(progress * n))
    const dt = (now - r.lastTime) / 1000
    if (dt <= 0) return
    const total = r.cumLength[n - 1] || 1
    const average = total / (r.duration / 1000)
    const speed = (r.cumLength[index] - r.cumLength[r.lastIndex]) / dt
    // With the ease-in-out timing the peak is ~1.6× the average; map that to full intensity.
    sound.move(speed / average / 1.6)
    r.lastIndex = index
    r.lastTime = now
  }

  /** Items currently selected, bottom to top. */
  getSelectedItems(): SceneItem[] {
    return this.selectedItems()
  }

  /**
   * Enter copy-area mode: the user drags a rectangle and `onDone` receives it in world units
   * (from inside the pointerup handler, so it can write to the clipboard), or null if cancelled.
   */
  startAreaCapture(onDone: (area: Rect | null) => void): boolean {
    if (this.busy) return false
    this.capture?.onDone(null)
    this.capture = { onDone, drag: null }
    this.updateCursor()
    return true
  }

  cancelAreaCapture(): void {
    this.finishCapture(null)
  }

  private finishCapture(area: Rect | null): void {
    const cap = this.capture
    if (!cap) return
    this.capture = null
    this.updateCursor()
    cap.onDone(area)
  }

  getCamera(): Camera {
    return this.camera
  }

  /** Replace the document (opening a sketch). Clears history, selection and any in-progress gesture. */
  loadDocument(items: SceneItem[], camera?: Camera): void {
    this.draft = null
    this.erasing = null
    this.selecting = null
    if (this.editing) {
      this.editing = null
      this.hooks.onTextEdit(null)
    }
    this.selected = new Set()
    this.camera = camera ?? { x: this.width / 2, y: this.height / 2, zoom: 1 }
    // Free the previous sketch's pictures and start loading this one's (off-screen ones too,
    // so exports and copies have them).
    const ids = imageAssetIds(items)
    imageRegistry.retainOnly(ids)
    for (const id of ids) void imageRegistry.load(id)
    this.scene.load(items) // triggers onChange → render + state
  }

  /** Recolor / resize the selected items (no-op when nothing is selected). */
  applyStyle(change: StyleChange): void {
    if (this.selected.size === 0 || this.busy) return
    const updated = this.selectedItems().map((item): SceneItem => {
      if (item.type === 'image') return item // color and size don't apply to pictures
      let next: SceneItem = change.color ? { ...item, color: change.color } : item
      if (change.size !== undefined) {
        if (next.type === 'text') {
          const fontSize = fontSizeFor(change.size)
          next = { ...next, fontSize, ...measureText(next.text, fontSize) }
        } else {
          next = { ...next, size: change.size }
        }
      }
      return next
    })
    this.scene.updateItems(updated)
  }

  /**
   * Add pictures (already stored) as one undo step, centered on `at` (screen px) or the view.
   * Retina screenshots show at their real on-screen size; anything bigger than ~70% of the
   * view is scaled down to fit. Several images cascade slightly.
   */
  addImages(images: { assetId: string; width: number; height: number }[], at?: [number, number]): void {
    if (images.length === 0) return
    this.finishReveal()
    if (this.busy) return
    const [cx, cy] = screenToWorld(this.camera, ...(at ?? [this.width / 2, this.height / 2]))
    const maxW = (this.width * 0.7) / this.camera.zoom
    const maxH = (this.height * 0.7) / this.camera.zoom
    const dpr = window.devicePixelRatio || 1
    const step = 24 / this.camera.zoom
    const items: ImageItem[] = images.map((img, i) => {
      const scale = Math.min(1 / dpr, maxW / img.width, maxH / img.height)
      const width = img.width * scale
      const height = img.height * scale
      return {
        id: newId(),
        type: 'image',
        color: '',
        assetId: img.assetId,
        x: cx - width / 2 + i * step,
        y: cy - height / 2 + i * step,
        width,
        height,
      }
    })
    this.scene.addItems(items)
    this.hooks.onRequestTool('select')
    this.tool = 'select'
    this.setSelection(items.map((i) => i.id))
    this.updateCursor()
  }

  /** Move the selection to the top or bottom of the stack. */
  arrangeSelection(to: 'front' | 'back'): void {
    if (this.selected.size === 0 || this.busy) return
    this.scene.reorder(this.selected, to)
  }

  deleteSelection(): void {
    if (this.selected.size === 0 || this.busy) return
    this.scene.removeItems(this.selected)
    this.setSelection([])
  }

  duplicateSelection(): void {
    if (this.selected.size === 0 || this.busy) return
    const d = DUPLICATE_OFFSET_PX / this.camera.zoom
    const copies = this.selectedItems().map((i) => ({ ...transformItem(i, translation(d, d)), id: newId() }))
    this.scene.addItems(copies)
    this.setSelection(copies.map((c) => c.id))
  }

  selectAll(): void {
    this.setSelection(this.scene.getItems().map((i) => i.id))
  }

  undo(): void {
    if (!this.busy) this.scene.undo()
  }

  redo(): void {
    if (!this.busy) this.scene.redo()
  }

  zoomBy(factor: number): void {
    this.setCamera(zoomAt(this.camera, this.width / 2, this.height / 2, this.camera.zoom * factor))
  }

  resetZoom(): void {
    this.setCamera(zoomAt(this.camera, this.width / 2, this.height / 2, 1))
  }

  fitToContent(): void {
    const bounds = unionRects(this.scene.getItems().map(itemBounds))
    if (!bounds) {
      this.setCamera({ x: this.width / 2, y: this.height / 2, zoom: 1 })
    } else {
      this.setCamera(fitRect(bounds, this.width, this.height, FIT_PADDING))
    }
  }

  /**
   * Finish the current text edit with the overlay's final text.
   * Empty text deletes the item (or discards a new one).
   */
  commitText(text: string): void {
    if (!this.editing) return
    const { item, isNew } = this.editing
    this.editing = null
    this.hooks.onTextEdit(null)

    const trimmed = text.replace(/\s+$/, '')
    if (!trimmed) {
      if (!isNew) this.scene.removeItems([item.id])
    } else if (isNew) {
      this.scene.addItem({ ...item, text: trimmed, ...measureText(trimmed, item.fontSize) })
    } else if (trimmed !== item.text) {
      this.scene.updateItem({ ...item, text: trimmed, ...measureText(trimmed, item.fontSize) })
    }
    this.committedDirty = true
    this.requestRender()
  }

  // ---- input -----------------------------------------------------------------

  /** True while a gesture that creates or deletes items is in progress. */
  private get busy(): boolean {
    return this.draft !== null || this.erasing !== null || this.editing !== null || this.selecting !== null
  }

  private onPointerDown = (e: PointerEvent) => {
    this.finishReveal()
    if (this.draft || this.erasing || this.selecting || this.panning) return
    const [sx, sy] = this.local(e)

    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault()
      this.panning = { pointerId: e.pointerId, lastX: sx, lastY: sy }
      this.canvas.setPointerCapture(e.pointerId)
      this.updateCursor()
      return
    }
    if (e.button !== 0) return

    if (this.capture) {
      const [wx, wy] = screenToWorld(this.camera, sx, sy)
      this.capture.drag = { pointerId: e.pointerId, start: [wx, wy], end: [wx, wy] }
      this.canvas.setPointerCapture(e.pointerId)
      this.requestRender()
      return
    }

    // A click on the canvas while typing just finishes the text (the overlay commits on blur).
    if (this.editing) {
      e.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
      return
    }

    const [wx, wy] = screenToWorld(this.camera, sx, sy)
    const { color, size } = this.hooks.getBrush()

    if (this.tool === 'select') {
      this.beginSelectGesture(e, sx, sy, wx, wy)
      return
    }

    if (this.tool === 'text') {
      // preventDefault stops the browser moving focus away from the overlay we're about to show.
      e.preventDefault()
      this.beginTextEdit(wx, wy, color, size)
      return
    }

    if (this.tool === 'eraser') {
      this.erasing = { pointerId: e.pointerId, ids: new Set(), last: [wx, wy] }
      this.canvas.setPointerCapture(e.pointerId)
      this.eraseAlong(wx, wy, wx, wy)
      return
    }

    const id = newId()
    if (isShapeTool(this.tool)) {
      this.draft = {
        pointerId: e.pointerId,
        startTime: e.timeStamp,
        item: { id, type: 'shape', shape: this.tool, color, size, x1: wx, y1: wy, x2: wx, y2: wy },
      }
    } else {
      this.draft = {
        pointerId: e.pointerId,
        startTime: e.timeStamp,
        item: { id, type: 'stroke', color, size, points: [[wx, wy, 0]] },
      }
    }
    this.canvas.setPointerCapture(e.pointerId)
    this.requestRender()
  }

  private onPointerMove = (e: PointerEvent) => {
    this.hover = this.local(e)
    if (this.tool === 'eraser') this.requestRender() // move the eraser outline

    if (this.capture?.drag && e.pointerId === this.capture.drag.pointerId) {
      this.capture.drag.end = screenToWorld(this.camera, ...this.local(e))
      this.requestRender()
      return
    }
    if (this.selecting && e.pointerId === this.selecting.pointerId) {
      this.updateSelectGesture(e)
      return
    }
    if (this.tool === 'select' && !this.busy && !this.panning && !this.spaceDown) {
      this.canvas.style.cursor = this.hoverCursor(...this.hover)
    }

    if (this.panning && e.pointerId === this.panning.pointerId) {
      const [sx, sy] = this.local(e)
      const dx = sx - this.panning.lastX
      const dy = sy - this.panning.lastY
      this.panning.lastX = sx
      this.panning.lastY = sy
      this.setCamera({ ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy })
      return
    }

    if (this.draft && e.pointerId === this.draft.pointerId) {
      const { item, startTime } = this.draft
      if (item.type === 'shape') {
        const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
        ;[item.x2, item.y2] = e.shiftKey ? constrainShapeEnd(item.shape, item.x1, item.y1, wx, wy) : [wx, wy]
      } else {
        // Coalesced events recover the full-rate samples the browser batched into this frame.
        for (const ev of this.samples(e)) {
          const [wx, wy] = screenToWorld(this.camera, ...this.local(ev))
          item.points.push([wx, wy, Math.round(ev.timeStamp - startTime)])
        }
      }
      this.requestRender()
      return
    }

    if (this.erasing && e.pointerId === this.erasing.pointerId) {
      for (const ev of this.samples(e)) {
        const [wx, wy] = screenToWorld(this.camera, ...this.local(ev))
        const [lx, ly] = this.erasing.last
        this.eraseAlong(lx, ly, wx, wy)
        this.erasing.last = [wx, wy]
      }
    }
  }

  private onPointerLeave = () => {
    this.hover = null
    this.requestRender()
  }

  private onPointerUp = (e: PointerEvent) => {
    if (this.panning && e.pointerId === this.panning.pointerId) {
      this.panning = null
      this.updateCursor()
      return
    }
    if (this.capture?.drag && e.pointerId === this.capture.drag.pointerId) {
      const { start, end } = this.capture.drag
      const area = rectFromPoints(start[0], start[1], end[0], end[1])
      const tiny = Math.min(area.maxX - area.minX, area.maxY - area.minY) * this.camera.zoom < 4
      // A click without a real drag keeps the mode active so the user can try again.
      if (tiny) {
        this.capture.drag = null
        this.requestRender()
      } else {
        this.finishCapture(area)
      }
      return
    }
    if (this.selecting && e.pointerId === this.selecting.pointerId) {
      this.endSelectGesture()
      return
    }
    if (this.draft && e.pointerId === this.draft.pointerId) {
      const { item } = this.draft
      this.draft = null
      if (item.type === 'shape') {
        const extentPx = Math.hypot(item.x2 - item.x1, item.y2 - item.y1) * this.camera.zoom
        if (extentPx >= MIN_SHAPE_PX) this.scene.addItem(item)
        else this.requestRender() // clear the tiny draft
      } else {
        this.scene.addItem(item)
      }
      return
    }
    if (this.erasing && e.pointerId === this.erasing.pointerId) {
      const { ids } = this.erasing
      this.erasing = null
      // One undo step per erase gesture, however many items it touched.
      if (ids.size > 0) this.scene.removeItems(ids)
      this.committedDirty = true
      this.requestRender()
    }
  }

  // ---- selection ---------------------------------------------------------------

  private selectedItems(): SceneItem[] {
    return this.scene.getItems().filter((i) => this.selected.has(i.id))
  }

  private setSelection(ids: Iterable<string>): void {
    const next = new Set(ids)
    const same = next.size === this.selected.size && [...next].every((id) => this.selected.has(id))
    if (same) return
    this.selected = next
    this.requestRender()
    this.emitState()
  }

  /** World-space bounds of the selection (unpadded), or null when empty. */
  private selectionBounds(): Rect | null {
    return unionRects(this.selectedItems().map(itemBounds))
  }

  /** Topmost item under a world point, using the forgiving selection hit test. */
  private itemAt(wx: number, wy: number): SceneItem | null {
    const items = this.scene.getItems()
    const r = SELECT_SLOP_PX / this.camera.zoom
    for (let i = items.length - 1; i >= 0; i--) {
      if (itemSelectHit(items[i], wx, wy, r)) return items[i]
    }
    return null
  }

  /** Selection outline in screen px (padded), optionally transformed by an in-progress move/resize. */
  private selectionScreenRect(m: Affine = IDENTITY): Rect | null {
    const b = this.selectionBounds()
    if (!b) return null
    const [ax, ay] = worldToScreen(this.camera, b.minX * m.sx + m.tx, b.minY * m.sy + m.ty)
    const [bx, by] = worldToScreen(this.camera, b.maxX * m.sx + m.tx, b.maxY * m.sy + m.ty)
    const r = rectFromPoints(ax, ay, bx, by)
    const p = SELECTION_PAD_PX
    return { minX: r.minX - p, minY: r.minY - p, maxX: r.maxX + p, maxY: r.maxY + p }
  }

  /** The resize handle under a screen point, with the world corner it drags and the fixed opposite corner. */
  private handleAt(sx: number, sy: number): { corner: Corner; drag: [number, number]; anchor: [number, number] } | null {
    const b = this.selectionBounds()
    const r = this.selectionScreenRect()
    if (!b || !r) return null
    const tol = HANDLE_SIZE / 2 + 3
    const corners: { corner: Corner; screen: [number, number]; drag: [number, number]; anchor: [number, number] }[] = [
      { corner: 'nw', screen: [r.minX, r.minY], drag: [b.minX, b.minY], anchor: [b.maxX, b.maxY] },
      { corner: 'ne', screen: [r.maxX, r.minY], drag: [b.maxX, b.minY], anchor: [b.minX, b.maxY] },
      { corner: 'sw', screen: [r.minX, r.maxY], drag: [b.minX, b.maxY], anchor: [b.maxX, b.minY] },
      { corner: 'se', screen: [r.maxX, r.maxY], drag: [b.maxX, b.maxY], anchor: [b.minX, b.minY] },
    ]
    const hit = corners.find((c) => Math.abs(c.screen[0] - sx) <= tol && Math.abs(c.screen[1] - sy) <= tol)
    return hit ? { corner: hit.corner, drag: hit.drag, anchor: hit.anchor } : null
  }

  private hoverCursor(sx: number, sy: number): string {
    const h = this.handleAt(sx, sy)
    if (h) return h.corner === 'nw' || h.corner === 'se' ? 'nwse-resize' : 'nesw-resize'
    const [wx, wy] = screenToWorld(this.camera, sx, sy)
    const b = this.selectionBounds()
    if ((b && pointInRect(wx, wy, b)) || this.itemAt(wx, wy)) return 'move'
    return 'default'
  }

  private beginSelectGesture(e: PointerEvent, sx: number, sy: number, wx: number, wy: number): void {
    const pointerId = e.pointerId
    this.canvas.setPointerCapture(pointerId)

    const handle = this.handleAt(sx, sy)
    if (handle) {
      const items = this.selectedItems()
      this.selecting = {
        kind: 'resize',
        pointerId,
        anchor: handle.anchor,
        corner: handle.drag,
        items,
        m: IDENTITY,
        forceUniform: items.some((i) => i.type === 'text' || i.type === 'image'),
      }
      this.committedDirty = true
      this.requestRender()
      return
    }

    const hit = this.itemAt(wx, wy)
    const bounds = this.selectionBounds()
    if (hit) {
      if (e.shiftKey) {
        const next = new Set(this.selected)
        if (next.has(hit.id)) next.delete(hit.id)
        else next.add(hit.id)
        this.setSelection(next)
        if (!next.has(hit.id)) return // shift-click deselected it: nothing to drag
      } else if (!this.selected.has(hit.id)) {
        this.setSelection([hit.id])
      }
      this.startMove(pointerId, wx, wy, hit.id)
    } else if (!e.shiftKey && bounds && pointInRect(wx, wy, bounds)) {
      this.startMove(pointerId, wx, wy, null)
    } else {
      const base = e.shiftKey ? new Set(this.selected) : new Set<string>()
      this.setSelection(base)
      this.selecting = { kind: 'marquee', pointerId, start: [wx, wy], end: [wx, wy], base }
      this.requestRender()
    }
  }

  private startMove(pointerId: number, wx: number, wy: number, clickedId: string | null): void {
    this.selecting = { kind: 'move', pointerId, start: [wx, wy], items: this.selectedItems(), m: IDENTITY, clickedId }
    this.committedDirty = true // hide originals; they're drawn as a moving overlay
    this.requestRender()
  }

  private updateSelectGesture(e: PointerEvent): void {
    const g = this.selecting!
    const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
    if (g.kind === 'move') {
      g.m = translation(wx - g.start[0], wy - g.start[1])
    } else if (g.kind === 'resize') {
      const [ax, ay] = g.anchor
      const [cx, cy] = g.corner
      let sx = Math.max(MIN_SCALE, (wx - ax) / (cx - ax || 1))
      let sy = Math.max(MIN_SCALE, (wy - ay) / (cy - ay || 1))
      if (g.forceUniform || e.shiftKey) sx = sy = Math.max(sx, sy)
      g.m = scaleAbout(ax, ay, sx, sy)
    } else {
      g.end = [wx, wy]
      const box = rectFromPoints(g.start[0], g.start[1], wx, wy)
      const inside = this.scene
        .getItems()
        .filter((i) => rectContains(box, itemBounds(i)))
        .map((i) => i.id)
      this.setSelection([...g.base, ...inside])
    }
    this.requestRender()
  }

  private endSelectGesture(): void {
    const g = this.selecting!
    this.selecting = null
    if (g.kind === 'move' || g.kind === 'resize') {
      if (!isIdentity(g.m)) {
        const resized = g.kind === 'resize'
        this.scene.updateItems(
          g.items.map((item) => {
            const next = transformItem(item, g.m)
            // Re-measure scaled text so its box matches the real glyph widths.
            return resized && next.type === 'text' ? { ...next, ...measureText(next.text, next.fontSize) } : next
          }),
        )
      } else if (g.kind === 'move' && g.clickedId && this.selected.size > 1) {
        // Plain click (no drag) on one item of a multi-selection selects just that item.
        this.setSelection([g.clickedId])
      }
    }
    this.committedDirty = true
    this.requestRender()
  }

  private onDoubleClick = (e: MouseEvent) => {
    if (this.tool !== 'select' || this.busy) return
    const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
    const hit = this.itemAt(wx, wy)
    if (hit?.type === 'text') this.editExisting(hit)
  }

  // ---- text ------------------------------------------------------------------

  private editExisting(item: TextItem): void {
    this.editing = { item, isNew: false }
    this.afterEditStart()
  }

  /** Clicking existing text edits it; clicking empty canvas starts a new text box there. */
  private beginTextEdit(wx: number, wy: number, color: string, brushSize: number): void {
    const items = this.scene.getItems()
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.type === 'text' && itemHitTest(it, wx, wy, 4 / this.camera.zoom)) {
        this.editExisting(it)
        return
      }
    }
    const fontSize = fontSizeFor(brushSize)
    const item: TextItem = {
      id: newId(),
      type: 'text',
      color,
      fontSize,
      text: '',
      // Center the first line vertically on the click point.
      x: wx,
      y: wy - (fontSize * LINE_HEIGHT) / 2,
      width: 0,
      height: fontSize * LINE_HEIGHT,
    }
    this.editing = { item, isNew: true }
    this.afterEditStart()
  }

  private afterEditStart(): void {
    this.committedDirty = true // hide the item on canvas while the overlay shows it
    this.requestRender()
    this.emitTextEdit()
  }

  /** Mark every item touched by the eraser swept from (ax, ay) to (bx, by), in world units. */
  private eraseAlong(ax: number, ay: number, bx: number, by: number): void {
    if (!this.erasing) return
    const r = ERASER_RADIUS_PX / this.camera.zoom
    const dist = Math.hypot(bx - ax, by - ay)
    const steps = Math.max(1, Math.ceil(dist / (r / 2)))
    const sweep = {
      minX: Math.min(ax, bx) - r,
      minY: Math.min(ay, by) - r,
      maxX: Math.max(ax, bx) + r,
      maxY: Math.max(ay, by) + r,
    }
    const { ids } = this.erasing
    let changed = false
    for (const item of this.scene.getItems()) {
      if (ids.has(item.id) || !rectsIntersect(itemBounds(item), sweep)) continue
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        if (itemHitTest(item, ax + (bx - ax) * t, ay + (by - ay) * t, r)) {
          ids.add(item.id)
          changed = true
          break
        }
      }
    }
    if (changed) {
      this.committedDirty = true
      this.requestRender()
    }
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault() // stop page scroll, browser zoom, and swipe-back navigation
    const [sx, sy] = this.local(e)
    let dx = e.deltaX
    let dy = e.deltaY
    if (e.deltaMode === WheelEvent.DOM_DELTA_LINE) {
      dx *= 16
      dy *= 16
    } else if (e.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
      dx *= this.width
      dy *= this.height
    }

    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinch arrives as ctrl+wheel in Chrome/Firefox. Safari uses gesture events.
      if (this.gesture) return
      const clamped = Math.max(-25, Math.min(25, dy))
      this.setCamera(zoomAt(this.camera, sx, sy, this.camera.zoom * Math.exp(-clamped * 0.01)))
    } else {
      if (e.shiftKey && dx === 0) {
        dx = dy
        dy = 0
      }
      this.setCamera({ ...this.camera, x: this.camera.x - dx, y: this.camera.y - dy })
    }
  }

  private onGestureStart = (e: Event) => {
    e.preventDefault()
    this.gesture = { startZoom: this.camera.zoom }
  }

  private onGestureChange = (e: Event) => {
    e.preventDefault()
    if (!this.gesture) return
    const g = e as GestureEvent
    const [sx, sy] = this.local(g)
    this.setCamera(zoomAt(this.camera, sx, sy, this.gesture.startZoom * g.scale))
  }

  private onGestureEnd = (e: Event) => {
    e.preventDefault()
    this.gesture = null
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.inputSuspended || isTypingTarget(e)) return
    if (!['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) this.finishReveal()
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()

    if (this.capture && key === 'escape') {
      e.preventDefault()
      this.finishCapture(null)
      return
    }
    if (e.code === 'Space') {
      e.preventDefault()
      if (!this.spaceDown) {
        this.spaceDown = true
        this.updateCursor()
      }
      return
    }
    if (this.selected.size > 0 && !this.busy) {
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault()
        this.deleteSelection()
        return
      }
      if (key === 'escape') {
        this.setSelection([])
        return
      }
      if (mod && key === 'd') {
        e.preventDefault()
        this.duplicateSelection()
        return
      }
      // ⌘⇧] / ⌘⇧[ — bring to front / send to back (matched by key position, since ⇧ changes the character).
      if (mod && e.shiftKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        e.preventDefault()
        this.arrangeSelection(e.code === 'BracketRight' ? 'front' : 'back')
        return
      }
      const arrows: Record<string, [number, number]> = {
        arrowleft: [-1, 0],
        arrowright: [1, 0],
        arrowup: [0, -1],
        arrowdown: [0, 1],
      }
      if (arrows[key] && !mod) {
        e.preventDefault()
        const step = (e.shiftKey ? 10 : 1) / this.camera.zoom
        const m = translation(arrows[key][0] * step, arrows[key][1] * step)
        this.scene.updateItems(this.selectedItems().map((i) => transformItem(i, m)))
        return
      }
    }
    if (mod && key === 'a') {
      e.preventDefault()
      if (this.busy) return
      this.hooks.onRequestTool('select')
      this.tool = 'select'
      this.selectAll()
      this.updateCursor()
      return
    }
    if (mod && key === 'z') {
      e.preventDefault()
      if (e.shiftKey) this.redo()
      else this.undo()
    } else if (mod && key === 'y') {
      e.preventDefault()
      this.redo()
    } else if (mod && (key === '=' || key === '+')) {
      e.preventDefault()
      this.zoomBy(1.25)
    } else if (mod && key === '-') {
      e.preventDefault()
      this.zoomBy(0.8)
    } else if (mod && key === '0') {
      e.preventDefault()
      this.resetZoom()
    } else if (e.shiftKey && !mod && e.code === 'Digit1') {
      e.preventDefault()
      this.fitToContent()
    }
  }

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      this.spaceDown = false
      this.updateCursor()
    }
  }

  private onBlur = () => {
    this.spaceDown = false
    this.updateCursor()
  }

  // ---- internals -------------------------------------------------------------

  private setCamera(cam: Camera): void {
    const zoomChanged = cam.zoom !== this.camera.zoom
    this.camera = cam
    this.committedDirty = true
    this.requestRender()
    if (zoomChanged) this.emitState()
    if (this.editing) this.emitTextEdit() // keep the overlay glued to the canvas
    this.hooks.onDocumentChange?.('camera')
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect()
    const first = this.width === 0
    this.left = rect.left
    this.top = rect.top
    this.width = rect.width
    this.height = rect.height
    this.renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1)
    if (first) this.camera = { x: rect.width / 2, y: rect.height / 2, zoom: 1 }
    this.committedDirty = true
    this.renderNow() // resizing clears the canvas; repaint synchronously to avoid a flash
  }

  private requestRender(): void {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.renderNow()
    })
  }

  private renderNow(): void {
    let revealProgress: number | null = null
    if (this.reveal) {
      const t = (performance.now() - this.reveal.start) / this.reveal.duration
      if (t >= 1) {
        this.endReveal()
        this.committedDirty = true // the finished curve joins the committed layer
      } else {
        revealProgress = 0.5 - Math.cos(Math.PI * t) / 2 // ease in and out, like a hand
        this.updateRevealSound(revealProgress)
      }
    }
    if (this.committedDirty) {
      const g = this.selecting
      const hidden = new Set<string>()
      if (this.editing) hidden.add(this.editing.item.id)
      if (g && g.kind !== 'marquee') for (const i of g.items) hidden.add(i.id)
      if (this.reveal) hidden.add(this.reveal.item.id) // drawn progressively on top instead
      this.renderer.renderCommitted(this.scene.getItems(), this.camera, {
        faded: this.erasing?.ids,
        hidden,
      })
      this.committedDirty = false
    }
    const g = this.selecting
    const transform = g && g.kind !== 'marquee' ? g : null
    const showEraser = this.tool === 'eraser' && this.hover && !this.panning && !this.spaceDown
    const selRect = this.selected.size > 0 && !this.editing ? this.selectionScreenRect(transform?.m) : null
    let marquee: Rect | null = null
    if (g?.kind === 'marquee') {
      const [ax, ay] = worldToScreen(this.camera, ...g.start)
      const [bx, by] = worldToScreen(this.camera, ...g.end)
      marquee = rectFromPoints(ax, ay, bx, by)
    }
    this.renderer.composite(this.camera, {
      draft: this.draft?.item ?? null,
      moving: transform ? { items: transform.items, m: transform.m } : null,
      selection: selRect ? { rect: selRect, handles: g?.kind !== 'marquee' } : null,
      marquee,
      eraser: showEraser && !this.capture ? { x: this.hover![0], y: this.hover![1], r: ERASER_RADIUS_PX } : null,
      capture: this.capture ? { rect: this.captureScreenRect() } : null,
      reveal: revealProgress !== null ? { item: this.reveal!.item, progress: revealProgress } : null,
    })
    if (revealProgress !== null) this.requestRender() // next animation frame
  }

  private captureScreenRect(): Rect | null {
    const drag = this.capture?.drag
    if (!drag) return null
    const [ax, ay] = worldToScreen(this.camera, ...drag.start)
    const [bx, by] = worldToScreen(this.camera, ...drag.end)
    return rectFromPoints(ax, ay, bx, by)
  }

  private emitState(): void {
    this.hooks.onStateChange({
      canUndo: this.scene.canUndo,
      canRedo: this.scene.canRedo,
      zoom: this.camera.zoom,
      selectionCount: this.selected.size,
      selectedCurve: this.selectedCurve(),
    })
  }

  private selectedCurve(): CurveItem | null {
    if (this.selected.size !== 1) return null
    const [id] = this.selected
    const item = this.scene.getItems().find((i) => i.id === id)
    return item?.type === 'curve' ? item : null
  }

  private emitTextEdit(): void {
    if (!this.editing) return
    const { item } = this.editing
    const [screenX, screenY] = worldToScreen(this.camera, item.x, item.y)
    this.hooks.onTextEdit({
      id: item.id,
      text: item.text,
      color: item.color,
      fontSize: item.fontSize,
      screenX,
      screenY,
      zoom: this.camera.zoom,
    })
  }

  private updateCursor(): void {
    this.canvas.style.cursor = this.panning
      ? 'grabbing'
      : this.spaceDown
        ? 'grab'
        : this.capture
          ? 'crosshair'
          : this.tool === 'eraser'
            ? 'none' // the renderer draws the eraser outline instead
            : this.tool === 'text'
              ? 'text'
              : this.tool === 'select'
                ? 'default'
                : 'crosshair'
    this.requestRender()
  }

  private samples(e: PointerEvent): PointerEvent[] {
    const coalesced = e.getCoalescedEvents?.()
    return coalesced && coalesced.length > 0 ? coalesced : [e]
  }

  private local(e: { clientX: number; clientY: number }): [number, number] {
    return [e.clientX - this.left, e.clientY - this.top]
  }

  private listen<E extends Event>(
    target: EventTarget,
    type: string,
    handler: (e: E) => void,
    options?: AddEventListenerOptions,
  ): void {
    const fn = handler as EventListener
    target.addEventListener(type, fn, options)
    this.disposers.push(() => target.removeEventListener(type, fn, options))
  }
}
