import { alignOffsets, type AlignEdge } from './align'
import { planDrop } from './drop'
import { fillTargetAt } from './fill'
import { newId } from './id'
import { fitRect, screenToWorld, visibleWorldRect, worldToScreen, zoomAt } from './camera'
import { PhysicsWorld, itemColliders, type Ball } from './physics'
import {
  BLAST_MS,
  BOMB_GRAVITY_PX,
  BOMB_RADIUS_PX,
  CANNON_GRAB_PX,
  aimAt,
  clampPower,
  fallCannon,
  launchVelocity,
  muzzle,
  planeHit,
  stepBomb,
  stepPlane,
  trajectory,
  type Blast,
  type Bomb,
  type Cannon,
  type Plane,
} from './cannon'
import { CURVES, curveGeometry, type CurveParams } from './curves'
import { LINE_HEIGHT, fitNodeHeight, fontSizeFor, labelFontSize, measureLabel, measureText } from './draw'
import {
  DEFAULT_NODE_SIZE,
  SIDES,
  bestSide,
  lockToAxis,
  attachedConnectorIds,
  connectsTo,
  nodeFontSize,
  nodeTextWidth,
  opposite,
  polylineMidpoint,
  rerouteConnector,
  sideDir,
  sidePoint,
} from './flow'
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
  type ConnectorEnd,
  type ConnectorItem,
  type CurveItem,
  type ImageItem,
  type NodeItem,
  type NodeShape,
  type Side,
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
  /** What kinds of flowchart items are selected (drives the selection bar's flow buttons). */
  selectionHasNodes: boolean
  selectionHasConnectors: boolean
}

/** Where and how the UI should show the text-editing overlay. */
export interface TextEditState {
  id: string
  text: string
  color: string
  fontSize: number
  /** Text anchor in CSS pixels relative to the canvas: top-left for 'left', center for 'center'. */
  screenX: number
  screenY: number
  zoom: number
  align: 'left' | 'center'
  /** Wrap lines at this width (world units) — box text. */
  wrapWidth?: number
}

export interface EngineHooks {
  getBrush(): { color: string; size: number }
  /** Shape for new boxes and routing for new arrows. */
  getFlowStyle?(): { shape: NodeShape; routing: 'elbow' | 'straight' }
  /** Bounciness (0–0.95) for the next ball dropped with the ball tool. */
  getBallBounce?(): number
  onStateChange(state: EngineState): void
  onTextEdit(edit: TextEditState | null): void
  /** Ask the UI to switch tools (e.g. ⌘A switches to Select). */
  onRequestTool(tool: Tool): void
  /** The document changed: 'items' for content, 'camera' for pan/zoom. Used for autosave. */
  onDocumentChange?(kind: 'items' | 'camera'): void
  /** Bounce sound for the ball toy: intensity 0–1, pitch ~1. */
  ballSound?: { bounce(intensity: number, pitch: number): void }
  /** Cannon toy sounds: firing and a bomb blowing something up. */
  cannonSound?: { fire(): void; boom(): void }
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

// Ball toy, in screen pixels (converted to world units with the current zoom).
const BALL_RADIUS_PX = 11
const GRAVITY_PX = 2200 // px/s²
const SETTLE_PX = 45 // px/s — slower contacts don't bounce
const MAX_THROW_PX = 2600 // px/s
const PHYSICS_DT = 1 / 480 // small steps so fast balls can't skip through thin lines
const MAX_BALLS = 30
/** Paint-bucket cursor (hot spot at the drip). */
const BUCKET_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1e1e1e" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M11 3 3.5 10.5a1.5 1.5 0 0 0 0 2.1l5.9 5.9a1.5 1.5 0 0 0 2.1 0L19 11z" fill="#fff"/><path d="M8 6.5 5 3.5"/><path d="M19 11c1.5 2 2.5 3.5 2.5 4.7a2 2 0 0 1-4 0c0-1.2 1-2.7 1.5-4.7z" fill="#1e1e1e"/></svg>',
)}") 19 20, crosshair`
// Drop everything: ground sits this far above the bottom of the view (clear of the bottom toolbar).
const DROP_FLOOR_PX = 80
const DROP_GRAVITY_PX = 2600 // px/s²
/** Items closer than this (screen px) count as touching and fall together. */
const DROP_TOUCH_PX = 2
const BALL_COLORS = ['#e03131', '#f08c00', '#2f9e44', '#1971c2', '#7048e8', '#e64980', '#fab005', '#12b886']

/** Gap between a box and one quick-added from its connection dot (world units). */
const QUICK_ADD_GAP = 72
/** Connection dots appear when the pointer is this close to a box (CSS px). */
const NODE_HOVER_MARGIN_PX = 24
const DOT_HIT_PX = 9

type Editing =
  | { kind: 'text'; item: TextItem; isNew: boolean }
  | { kind: 'node'; item: NodeItem }
  | { kind: 'label'; item: ConnectorItem }

type AttachTarget = { nodeId: string; side: Side }

type FlowGesture =
  | {
      kind: 'connect'
      pointerId: number
      fromNode: string
      fromSide: Side
      startScreen: [number, number]
      moved: boolean
      end: [number, number]
      target: AttachTarget | null
    }
  | { kind: 'reconnect'; pointerId: number; connId: string; which: 'from' | 'to'; end: [number, number]; target: AttachTarget | null }
  | { kind: 'place'; pointerId: number; start: [number, number]; end: [number, number]; shape: NodeShape }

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
  private editing: Editing | null = null
  private flow: FlowGesture | null = null
  private physics = new PhysicsWorld()
  private collidersDirty = true
  private lastPhysicsTime = 0
  private ballColor = 0
  /** Ball being held (click-and-drag throws it). */
  private held: { pointerId: number; ball: Ball; samples: [t: number, x: number, y: number][] } | null = null
  /**
   * "Drop everything" in progress: items fall (drawn offset, not yet moved in the scene);
   * when the last one lands they're moved for real in one undo step.
   */
  private drop: {
    start: number
    items: SceneItem[]
    dy: Map<string, number>
    /** Arrows attached to falling boxes (re-routed every frame). */
    followers: Set<string>
    landed: Set<string>
    g: number
    duration: number
    /** Commit as part of the previous undo step (the explosion that made things fall). */
    join: boolean
  } | null = null
  /** Cannon toy (not saved): shown while the cannon tool is active. */
  private cannon: Cannon | null = null
  /** Dragging from the cannon aims it; a click without moving fires. */
  private aiming: { pointerId: number; start: [number, number]; moved: boolean } | null = null
  private overCannon = false
  /** Show the whole flight path until this time (after aiming with the keys). */
  private aimGuideUntil = 0
  private bombs: Bomb[] = []
  private blasts: Blast[] = []
  private bombId = 0
  private lastToyTime = 0
  /** Little planes crossing the sky while the cannon is out. */
  private planes: Plane[] = []
  private nextPlaneAt = 0
  private planesDown = 0
  /** Items + bounds a bomb can hit; rebuilt after the scene changes. */
  private targets: { item: SceneItem; b: Rect }[] | null = null
  /** Box whose connection dots are showing (pointer is on or near it). */
  private hoverNodeId: string | null = null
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
      this.collidersDirty = true // balls bounce off the drawing as it is now
      this.targets = null // ...and bombs blow up the drawing as it is now
      if (this.drop) {
        this.drop = null // something else changed the drawing: the items stay where they were
        this.committedDirty = true
      }
      if (this.cannon) this.cannon.falling = true // its ground may be gone: drop if nothing is under it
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
    this.aiming = null
    this.overCannon = false
    if (tool !== 'select') this.setSelection([])
    if (tool === 'cannon' && this.cannon && !this.busy) {
      this.finishDrop()
      this.startDrop() // gravity is on while the cannon is out
    }
    this.updateCursor()
  }

  // ---- math curves -------------------------------------------------------------

  /** Add a curve in the middle of the view, select it, and animate it drawing itself. */
  addCurve(family: CurveFamily, params: CurveParams, rainbow: boolean): void {
    this.finishReveal()
    this.finishDrop()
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
    this.finishDrop()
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
    this.held = null
    this.physics.balls = [] // balls belong to the moment, not the sketch
    this.cannon = null
    this.drop = null
    this.aiming = null
    this.bombs = []
    this.blasts = []
    this.planes = []
    this.planesDown = 0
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
        } else if (next.type === 'node') {
          next = fitNodeHeight({ ...next, size: change.size }) // bigger text may need a taller box
        } else if (next.type === 'connector') {
          next = { ...next, size: change.size, ...measureLabel(next.label, change.size) }
        } else {
          next = { ...next, size: change.size }
        }
      }
      return next
    })
    this.scene.updateItems(this.withConnectors(updated))
  }

  /**
   * Add pictures (already stored) as one undo step, centered on `at` (screen px) or the view.
   * Retina screenshots show at their real on-screen size; anything bigger than ~70% of the
   * view is scaled down to fit. Several images cascade slightly.
   */
  addImages(images: { assetId: string; width: number; height: number }[], at?: [number, number]): void {
    if (images.length === 0) return
    this.finishReveal()
    this.finishDrop()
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

  /**
   * Line up the selected items on one edge (left/right/top/bottom of the whole selection),
   * as one undo step. Arrows attached to boxes aren't moved themselves — they re-route
   * to follow their boxes; free-standing arrows are aligned like any other item.
   */
  alignSelection(edge: AlignEdge): void {
    if (this.busy) return
    const movable = this.selectedItems().filter(
      (i) => !(i.type === 'connector' && ('nodeId' in i.from || 'nodeId' in i.to)),
    )
    if (movable.length < 2) return
    const offsets = alignOffsets(movable.map(itemBounds), edge)
    const changed = movable.flatMap((item, k) => {
      const [dx, dy] = offsets[k]
      return Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9 ? [] : [transformItem(item, translation(dx, dy))]
    })
    if (changed.length) this.scene.updateItems(this.withConnectors(changed))
  }

  deleteSelection(): void {
    if (this.selected.size === 0 || this.busy) return
    this.scene.removeItems(this.withAttached(this.selected)) // a box takes its arrows with it
    this.setSelection([])
  }

  duplicateSelection(): void {
    if (this.selected.size === 0 || this.busy) return
    const d = DUPLICATE_OFFSET_PX / this.camera.zoom
    const m = translation(d, d)
    const selection = this.selectedItems()
    const newIds = new Map(selection.map((i) => [i.id, newId()]))
    const copiedNodes = new Set(selection.filter((i) => i.type === 'node').map((i) => i.id))
    const copies: SceneItem[] = []
    for (const item of selection) {
      if (item.type === 'connector') {
        // Copy an arrow only if its boxes are copied too; it then connects the copies.
        const remap = (end: ConnectorEnd): ConnectorEnd | null =>
          'nodeId' in end
            ? copiedNodes.has(end.nodeId)
              ? { nodeId: newIds.get(end.nodeId)!, side: end.side }
              : null
            : { x: end.x + d, y: end.y + d }
        const from = remap(item.from)
        const to = remap(item.to)
        if (from && to) copies.push({ ...transformItem(item, m), id: newIds.get(item.id)!, from, to })
      } else {
        copies.push({ ...transformItem(item, m), id: newIds.get(item.id)! })
      }
    }
    const lookup = (id: string) => copies.find((c): c is NodeItem => c.id === id && c.type === 'node')
    const routed = copies.map((c) => (c.type === 'connector' ? rerouteConnector(c, lookup) : c))
    this.scene.addItems(routed)
    this.setSelection(routed.map((c) => c.id))
  }

  // ---- flowcharts ----------------------------------------------------------------

  /** Change the shape of the selected boxes. */
  setNodeShape(shape: NodeShape): void {
    if (this.busy) return
    const changed = this.selectedItems()
      .filter((i): i is NodeItem => i.type === 'node' && i.shape !== shape)
      .map((n) => fitNodeHeight({ ...n, shape }))
    if (changed.length) this.scene.updateItems(this.withConnectors(changed))
  }

  /** Switch the selected arrows between right-angle and straight. */
  setConnectorRouting(routing: 'elbow' | 'straight'): void {
    if (this.busy) return
    const changed = this.selectedItems()
      .filter((i): i is ConnectorItem => i.type === 'connector' && i.routing !== routing)
      .map((c) => ({ ...c, routing }))
    if (changed.length) this.scene.updateItems(this.withConnectors(changed))
  }

  private nodeById(id: string): NodeItem | undefined {
    const item = this.scene.getItems().find((i) => i.id === id)
    return item?.type === 'node' ? item : undefined
  }

  /**
   * The changed items plus every arrow attached to a changed box, re-routed to the new box
   * positions — so a move/resize/edit and its arrows are one undo step.
   */
  private withConnectors(changed: SceneItem[]): SceneItem[] {
    const changedById = new Map(changed.map((i) => [i.id, i]))
    const lookup = (id: string) => {
      const n = changedById.get(id) ?? this.nodeById(id)
      return n?.type === 'node' ? n : undefined
    }
    const nodeIds = new Set(changed.filter((i) => i.type === 'node').map((i) => i.id))
    const out = changed.map((i) => (i.type === 'connector' ? rerouteConnector(i, lookup) : i))
    for (const item of this.scene.getItems()) {
      if (item.type === 'connector' && !changedById.has(item.id) && connectsTo(item, nodeIds)) {
        out.push(rerouteConnector(item, lookup))
      }
    }
    return out
  }

  /** The given ids plus the arrows attached to any boxes among them. */
  private withAttached(ids: Iterable<string>): Set<string> {
    const set = new Set(ids)
    const nodeIds = new Set([...set].filter((id) => this.nodeById(id)))
    for (const id of attachedConnectorIds(this.scene.getItems(), nodeIds)) set.add(id)
    return set
  }

  private flowStyle(): { shape: NodeShape; routing: 'elbow' | 'straight' } {
    return this.hooks.getFlowStyle?.() ?? { shape: 'process', routing: 'elbow' }
  }

  private makeConnector(from: ConnectorEnd, to: ConnectorEnd, style: { color: string; size: number }): ConnectorItem {
    return {
      id: newId(),
      type: 'connector',
      color: style.color,
      size: style.size,
      from,
      to,
      routing: this.flowStyle().routing,
      points: [],
      label: '',
      labelWidth: 0,
      labelHeight: 0,
    }
  }

  /** Topmost box under (or within the hover margin of) a world point. */
  private nodeNear(wx: number, wy: number, marginPx: number, exclude?: string): NodeItem | null {
    const m = marginPx / this.camera.zoom
    const items = this.scene.getItems()
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.type !== 'node' || it.id === exclude) continue
      if (wx >= it.x - m && wx <= it.x + it.width + m && wy >= it.y - m && wy <= it.y + it.height + m) return it
    }
    return null
  }

  private nodeDots(node: NodeItem): [number, number][] {
    return SIDES.map((s) => worldToScreen(this.camera, ...sidePoint(node, s)))
  }

  /** The connection dot under a screen point (only on the box whose dots are showing). */
  private dotAt(sx: number, sy: number): AttachTarget | null {
    if (!this.hoverNodeId || (this.tool !== 'select' && this.tool !== 'node')) return null
    const node = this.nodeById(this.hoverNodeId)
    if (!node) return null
    const dots = this.nodeDots(node)
    const i = dots.findIndex(([x, y]) => Math.hypot(x - sx, y - sy) <= DOT_HIT_PX)
    return i >= 0 ? { nodeId: node.id, side: SIDES[i] } : null
  }

  /** A draggable end of the single selected arrow under a screen point. */
  private endpointAt(sx: number, sy: number): { connId: string; which: 'from' | 'to' } | null {
    const conn = this.singleSelectedConnector()
    if (!conn || conn.points.length < 2) return null
    const ends: ['from' | 'to', [number, number]][] = [
      ['from', conn.points[0]],
      ['to', conn.points[conn.points.length - 1]],
    ]
    for (const [which, p] of ends) {
      const [x, y] = worldToScreen(this.camera, ...p)
      if (Math.hypot(x - sx, y - sy) <= DOT_HIT_PX) return { connId: conn.id, which }
    }
    return null
  }

  private singleSelectedConnector(): ConnectorItem | null {
    if (this.selected.size !== 1) return null
    const [item] = this.selectedItems()
    return item?.type === 'connector' ? item : null
  }

  /**
   * Box + side an arrow end would attach to at this world point: the dot under the pointer if
   * it is right on one, otherwise the side facing the arrow's other end (`from`).
   */
  private attachTargetAt(wx: number, wy: number, from: [number, number], exclude?: string): AttachTarget | null {
    const node = this.nodeNear(wx, wy, 12, exclude)
    if (!node) return null
    const tol = (DOT_HIT_PX * 1.5) / this.camera.zoom
    const onDot = SIDES.find((s) => {
      const [px, py] = sidePoint(node, s)
      return Math.hypot(px - wx, py - wy) <= tol
    })
    return { nodeId: node.id, side: onDot ?? bestSide(node, [wx, wy], from) }
  }

  private placeNode(shape: NodeShape, cx: number, cy: number, style: { color: string; size: number }, size?: { width: number; height: number }): NodeItem {
    const { width, height } = size ?? DEFAULT_NODE_SIZE[shape]
    return { id: newId(), type: 'node', shape, color: style.color, size: style.size, x: cx - width / 2, y: cy - height / 2, width, height, text: '' }
  }

  /** Add new flow items as one undo step, select `focus` and start typing in it. */
  private commitFlowItems(items: SceneItem[], focus: NodeItem | null): void {
    const added = new Map(items.map((i) => [i.id, i]))
    const lookup = (id: string) => {
      const n = added.get(id) ?? this.nodeById(id)
      return n?.type === 'node' ? n : undefined
    }
    this.scene.addItems(items.map((i) => (i.type === 'connector' ? rerouteConnector(i, lookup) : i)))
    if (this.tool !== 'select') {
      this.tool = 'select'
      this.hooks.onRequestTool('select')
      this.updateCursor()
    }
    if (focus) {
      this.setSelection([focus.id])
      this.editing = { kind: 'node', item: focus }
      this.afterEditStart()
    }
  }

  /** Click on a connection dot: a new box one step away in that direction, connected. */
  private quickAdd(source: NodeItem, side: Side): void {
    const shape: NodeShape = 'process' // the next thing after a start, step or decision is usually a step
    const { width, height } = DEFAULT_NODE_SIZE[shape]
    const [dx, dy] = sideDir(side)
    const scx = source.x + source.width / 2
    const scy = source.y + source.height / 2
    // Center-to-center distance so the gap between the boxes is QUICK_ADD_GAP.
    const stepX = (source.width + width) / 2 + QUICK_ADD_GAP
    const stepY = (source.height + height) / 2 + QUICK_ADD_GAP
    let node = this.placeNode(shape, scx + dx * stepX, scy + dy * stepY, source)
    // If that spot is taken, keep stepping further out.
    for (let k = 0; k < 8; k++) {
      const overlaps = this.scene
        .getItems()
        .some((i) => i.type === 'node' && rectsIntersect(itemBounds(i), itemBounds(node)))
      if (!overlaps) break
      node = { ...node, x: node.x + dx * (width + QUICK_ADD_GAP), y: node.y + dy * (height + QUICK_ADD_GAP) }
    }
    const conn = this.makeConnector({ nodeId: source.id, side }, { nodeId: node.id, side: opposite(side) }, source)
    this.commitFlowItems([node, conn], node)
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
    const ed = this.editing
    if (!ed) return
    this.editing = null
    this.hooks.onTextEdit(null)

    const trimmed = text.replace(/\s+$/, '')
    if (ed.kind === 'node') {
      const cur = this.nodeById(ed.item.id)
      if (cur && trimmed !== cur.text) this.scene.updateItems(this.withConnectors([fitNodeHeight({ ...cur, text: trimmed })]))
      this.committedDirty = true
      this.requestRender()
      return
    }
    if (ed.kind === 'label') {
      const cur = this.scene.getItems().find((i): i is ConnectorItem => i.id === ed.item.id && i.type === 'connector')
      if (cur && trimmed !== cur.label) this.scene.updateItem({ ...cur, label: trimmed, ...measureLabel(trimmed, cur.size) })
      this.committedDirty = true
      this.requestRender()
      return
    }
    const { item, isNew } = ed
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
    return (
      this.draft !== null ||
      this.erasing !== null ||
      this.editing !== null ||
      this.selecting !== null ||
      this.flow !== null ||
      this.held !== null ||
      this.aiming !== null
    )
  }

  private onPointerDown = (e: PointerEvent) => {
    this.finishReveal()
    this.finishDrop()
    if (this.draft || this.erasing || this.selecting || this.panning || this.flow) return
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

    // Flowcharts: drag an arrow's end, or start an arrow from a box's connection dot.
    if (this.tool === 'select' || this.tool === 'node') {
      const end = this.tool === 'select' ? this.endpointAt(sx, sy) : null
      const dot = end ? null : this.dotAt(sx, sy)
      if (end || dot) {
        e.preventDefault()
        this.canvas.setPointerCapture(e.pointerId)
        this.flow = end
          ? { kind: 'reconnect', pointerId: e.pointerId, connId: end.connId, which: end.which, end: [wx, wy], target: null }
          : {
              kind: 'connect',
              pointerId: e.pointerId,
              fromNode: dot!.nodeId,
              fromSide: dot!.side,
              startScreen: [sx, sy],
              moved: false,
              end: [wx, wy],
              target: null,
            }
        this.committedDirty = true
        this.requestRender()
        return
      }
    }

    if (this.tool === 'select') {
      this.beginSelectGesture(e, sx, sy, wx, wy)
      return
    }

    if (this.tool === 'node') {
      this.canvas.setPointerCapture(e.pointerId)
      this.flow = { kind: 'place', pointerId: e.pointerId, start: [wx, wy], end: [wx, wy], shape: this.flowStyle().shape }
      this.requestRender()
      return
    }

    if (this.tool === 'text') {
      // preventDefault stops the browser moving focus away from the overlay we're about to show.
      e.preventDefault()
      this.beginTextEdit(wx, wy, color, size)
      return
    }

    if (this.tool === 'ball') {
      // Grab a new ball; releasing drops it (or throws it, if the pointer was moving).
      if (this.physics.balls.length >= MAX_BALLS) this.physics.balls.shift()
      const color = BALL_COLORS[this.ballColor++ % BALL_COLORS.length]
      const bounce = this.hooks.getBallBounce?.()
      const ball = this.physics.addBall({ x: wx, y: wy, vx: 0, vy: 0, r: BALL_RADIUS_PX / this.camera.zoom, color, held: true, bounce })
      this.held = { pointerId: e.pointerId, ball, samples: [[e.timeStamp, wx, wy]] }
      this.canvas.setPointerCapture(e.pointerId)
      this.requestRender()
      return
    }

    if (this.tool === 'fill') {
      this.fillAt(wx, wy, color)
      return
    }

    if (this.tool === 'cannon') {
      if (this.cannon && this.isOverCannon(sx, sy)) {
        // Grab the cannon: drag to aim, or just click to fire.
        this.aiming = { pointerId: e.pointerId, start: [sx, sy], moved: false }
        this.canvas.setPointerCapture(e.pointerId)
      } else {
        // Place the cannon here (or move it), keeping its aim.
        this.cannon = { angle: -Math.PI / 4, power: 0.6, ...this.cannon, x: wx, y: wy, falling: true, vy: 0 }
        this.finishDrop()
        this.startDrop() // gravity is on while the cannon is out
        this.nextPlaneAt = Math.max(this.nextPlaneAt, performance.now() + 1200)
        this.overCannon = true
        this.updateCursor()
      }
      this.requestRender()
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
    if (this.aiming && e.pointerId === this.aiming.pointerId && this.cannon) {
      const [sx, sy] = this.local(e)
      if (Math.hypot(sx - this.aiming.start[0], sy - this.aiming.start[1]) > 4) this.aiming.moved = true
      if (this.aiming.moved) Object.assign(this.cannon, aimAt(this.cannon, ...screenToWorld(this.camera, sx, sy), this.camera.zoom))
      this.requestRender()
      return
    }
    if (this.tool === 'cannon' && this.cannon && !this.busy) {
      const over = this.isOverCannon(...this.local(e))
      if (over !== this.overCannon) {
        this.overCannon = over
        this.updateCursor()
      }
    }
    if (this.held && e.pointerId === this.held.pointerId) {
      const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
      this.held.ball.x = wx
      this.held.ball.y = wy
      this.held.samples.push([e.timeStamp, wx, wy])
      if (this.held.samples.length > 8) this.held.samples.shift()
      this.requestRender()
      return
    }
    if (this.flow && e.pointerId === this.flow.pointerId) {
      const [sx, sy] = this.local(e)
      const [wx, wy] = screenToWorld(this.camera, sx, sy)
      const f = this.flow
      f.end = [wx, wy]
      // Arrow ends in empty space stay on a straight horizontal/vertical line (⌥ drags freely);
      // over a box they attach to it wherever it is.
      const lock = (origin: [number, number], side: Side | null, target: AttachTarget | null) => {
        if (!target && !e.altKey) f.end = lockToAxis(origin, side, [wx, wy])
      }
      if (f.kind === 'connect') {
        f.moved ||= Math.hypot(sx - f.startScreen[0], sy - f.startScreen[1]) > 4
        const source = this.nodeById(f.fromNode)
        if (source) {
          const origin = sidePoint(source, f.fromSide)
          f.target = this.attachTargetAt(wx, wy, origin, f.fromNode)
          lock(origin, f.fromSide, f.target)
        }
      } else if (f.kind === 'reconnect') {
        const conn = this.scene.getItems().find((i): i is ConnectorItem => i.id === f.connId && i.type === 'connector')
        if (conn) {
          // The end that stays put: an arrow's first point is its "from" end, the last its "to" end.
          const fixedEnd = f.which === 'to' ? conn.from : conn.to
          const fixed = f.which === 'to' ? conn.points[0] : conn.points[conn.points.length - 1]
          f.target = this.attachTargetAt(wx, wy, fixed)
          lock(fixed, 'nodeId' in fixedEnd ? fixedEnd.side : null, f.target)
        }
      }
      this.requestRender()
      return
    }
    // Show connection dots on the box under / near the pointer.
    if ((this.tool === 'select' || this.tool === 'node') && !this.busy && !this.panning && !this.spaceDown) {
      const [wx, wy] = screenToWorld(this.camera, ...this.hover)
      const near = this.nodeNear(wx, wy, NODE_HOVER_MARGIN_PX)?.id ?? null
      if (near !== this.hoverNodeId || near) {
        this.hoverNodeId = near
        this.requestRender()
      }
    }
    if (this.tool === 'select' && !this.busy && !this.panning && !this.spaceDown) {
      this.canvas.style.cursor = this.hoverCursor(...this.hover)
    } else if (this.tool === 'node' && !this.busy) {
      this.canvas.style.cursor = this.dotAt(...this.hover) ? 'crosshair' : 'copy'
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
    this.hoverNodeId = null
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
    if (this.flow && e.pointerId === this.flow.pointerId) {
      this.endFlowGesture()
      return
    }
    if (this.aiming && e.pointerId === this.aiming.pointerId) {
      const { moved } = this.aiming
      this.aiming = null
      if (!moved) this.fireCannon()
      this.requestRender()
      return
    }
    if (this.held && e.pointerId === this.held.pointerId) {
      const { ball, samples } = this.held
      this.held = null
      // Throw velocity: pointer movement over roughly the last 80 ms.
      const [t1, x1, y1] = samples[samples.length - 1]
      const first = samples.find(([t]) => t1 - t <= 80) ?? samples[samples.length - 1]
      const dt = (t1 - first[0]) / 1000
      let vx = dt > 0.005 ? (x1 - first[1]) / dt : 0
      let vy = dt > 0.005 ? (y1 - first[2]) / dt : 0
      const max = MAX_THROW_PX / this.camera.zoom
      const speed = Math.hypot(vx, vy)
      if (speed > max) {
        vx *= max / speed
        vy *= max / speed
      }
      // A pointer that stopped before letting go just drops the ball.
      if (e.timeStamp - t1 > 60) vx = vy = 0
      Object.assign(ball, { vx, vy, held: false })
      this.lastPhysicsTime = 0
      this.requestRender()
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
      if (ids.size > 0) this.scene.removeItems(this.withAttached(ids))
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
    if (this.onlyConnectorsSelected()) return null // arrows are reshaped by their ends, not resized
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

  private onlyConnectorsSelected(): boolean {
    return this.selected.size > 0 && this.selectedItems().every((i) => i.type === 'connector')
  }

  private hoverCursor(sx: number, sy: number): string {
    if (this.endpointAt(sx, sy)) return 'grab'
    if (this.dotAt(sx, sy)) return 'crosshair'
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
          this.withConnectors(
            g.items.map((item) => {
              const next = transformItem(item, g.m)
              // Re-measure scaled text so its box matches the real glyph widths.
              return resized && next.type === 'text' ? { ...next, ...measureText(next.text, next.fontSize) } : next
            }),
          ),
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
    if (hit) this.editItem(hit)
  }

  /** Start editing an item's text: text boxes, box labels and arrow labels. */
  private editItem(item: SceneItem): void {
    if (item.type === 'text') this.editExisting(item)
    else if (item.type === 'node') {
      this.editing = { kind: 'node', item }
      this.afterEditStart()
    } else if (item.type === 'connector') {
      this.editing = { kind: 'label', item }
      this.afterEditStart()
    }
  }

  private endFlowGesture(): void {
    const f = this.flow!
    this.flow = null
    this.committedDirty = true
    this.requestRender()
    const brush = this.hooks.getBrush()

    if (f.kind === 'place') {
      const [ax, ay] = f.start
      const [bx, by] = f.end
      const dragged = Math.hypot(bx - ax, by - ay) * this.camera.zoom > 8
      const node = dragged
        ? this.placeNode(f.shape, (ax + bx) / 2, (ay + by) / 2, brush, {
            width: Math.max(40, Math.abs(bx - ax)),
            height: Math.max(30, Math.abs(by - ay)),
          })
        : this.placeNode(f.shape, ax, ay, brush)
      this.commitFlowItems([node], node)
      return
    }

    if (f.kind === 'reconnect') {
      const conn = this.scene.getItems().find((i): i is ConnectorItem => i.id === f.connId && i.type === 'connector')
      if (!conn) return
      const end: ConnectorEnd = f.target ?? { x: f.end[0], y: f.end[1] }
      this.scene.updateItems(this.withConnectors([{ ...conn, [f.which]: end }]))
      return
    }

    const source = this.nodeById(f.fromNode)
    if (!source) return
    if (!f.moved) {
      this.quickAdd(source, f.fromSide)
    } else if (f.target) {
      this.commitFlowItems([this.makeConnector({ nodeId: source.id, side: f.fromSide }, f.target, source)], null)
    } else {
      // Dropped on empty canvas: a new box there, attached on the side facing the source.
      const node = this.placeNode('process', f.end[0], f.end[1], source)
      const [fx, fy] = sidePoint(source, f.fromSide)
      const conn = this.makeConnector({ nodeId: source.id, side: f.fromSide }, { nodeId: node.id, side: bestSide(node, f.end, [fx, fy]) }, source)
      this.commitFlowItems([node, conn], node)
    }
  }

  /** In-progress flow items to draw on top (arrow being dragged, box being placed). */
  private flowDraft(): SceneItem[] {
    const f = this.flow
    if (!f) return []
    const brush = this.hooks.getBrush()
    if (f.kind === 'place') {
      const [ax, ay] = f.start
      const [bx, by] = f.end
      if (Math.hypot(bx - ax, by - ay) * this.camera.zoom <= 8) return []
      return [this.placeNode(f.shape, (ax + bx) / 2, (ay + by) / 2, brush, { width: Math.abs(bx - ax), height: Math.abs(by - ay) })]
    }
    const lookup = (id: string) => this.nodeById(id)
    const free: ConnectorEnd = f.target ?? { x: f.end[0], y: f.end[1] }
    if (f.kind === 'connect') {
      if (!f.moved) return []
      const source = this.nodeById(f.fromNode)
      if (!source) return []
      return [rerouteConnector(this.makeConnector({ nodeId: source.id, side: f.fromSide }, free, source), lookup)]
    }
    const conn = this.scene.getItems().find((i): i is ConnectorItem => i.id === f.connId && i.type === 'connector')
    return conn ? [rerouteConnector({ ...conn, [f.which]: free }, lookup)] : []
  }

  /** Arrows attached to boxes being moved/resized, re-routed live (they're hidden in the committed layer). */
  private transformPreview(g: { items: SceneItem[]; m: Affine }): { ids: Set<string>; extras: SceneItem[] } {
    const movingIds = new Set(g.items.map((i) => i.id))
    const moved = new Map(
      g.items.filter((i): i is NodeItem => i.type === 'node').map((n) => [n.id, transformItem(n, g.m)]),
    )
    const nodeIds = new Set(moved.keys())
    const lookup = (id: string) => moved.get(id) ?? this.nodeById(id)
    const conns = this.scene
      .getItems()
      .filter((i): i is ConnectorItem => i.type === 'connector' && (movingIds.has(i.id) || connectsTo(i, nodeIds)))
    return {
      ids: new Set(conns.map((c) => c.id)),
      extras: conns.map((c) => rerouteConnector(movingIds.has(c.id) ? transformItem(c, g.m) : c, lookup)),
    }
  }

  // ---- text ------------------------------------------------------------------

  private editExisting(item: TextItem): void {
    this.editing = { kind: 'text', item, isNew: false }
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
    this.editing = { kind: 'text', item, isNew: true }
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
    if (!['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) {
      this.finishReveal()
      this.finishDrop()
    }
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()

    if (key === 'escape' && (this.physics.balls.length || this.bombs.length) && !this.held) {
      this.physics.balls = [] // Esc clears the balls and bombs in flight
      this.bombs = []
      this.requestRender()
    }
    // Cannon: ←/→ turn the barrel, ↑/↓ change the power, Enter fires.
    if (this.tool === 'cannon' && this.cannon && !mod && !this.busy) {
      const turn = ((e.shiftKey ? 10 : 2) * Math.PI) / 180
      const c = this.cannon
      const actions: Record<string, () => void> = {
        arrowleft: () => (c.angle -= turn),
        arrowright: () => (c.angle += turn),
        arrowup: () => (c.power = clampPower(c.power + (e.shiftKey ? 0.2 : 0.05))),
        arrowdown: () => (c.power = clampPower(c.power - (e.shiftKey ? 0.2 : 0.05))),
        enter: () => this.fireCannon(),
      }
      if (actions[key]) {
        actions[key]()
        this.aimGuideUntil = performance.now() + 1200 // show the full flight while adjusting
        e.preventDefault()
        this.requestRender()
        return
      }
    }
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
      if (key === 'enter' && !mod && this.selected.size === 1) {
        e.preventDefault()
        this.editItem(this.selectedItems()[0])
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
      // ⌥A / ⌥D / ⌥W / ⌥S — align left / right / top / bottom (by key position: ⌥ changes the character on a Mac).
      const alignKeys: Record<string, AlignEdge> = { KeyA: 'left', KeyD: 'right', KeyW: 'top', KeyS: 'bottom' }
      if (e.altKey && !mod && !e.shiftKey && alignKeys[e.code]) {
        e.preventDefault()
        this.alignSelection(alignKeys[e.code])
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
        this.scene.updateItems(this.withConnectors(this.selectedItems().map((i) => transformItem(i, m))))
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

  /** Advance the bouncing balls to now; drop the ones that fell below the view. */
  private stepPhysics(): void {
    const now = performance.now()
    const dt = this.lastPhysicsTime ? Math.min(0.05, (now - this.lastPhysicsTime) / 1000) : 0
    this.lastPhysicsTime = now
    if (this.collidersDirty) {
      this.physics.setColliders(this.scene.getItems().flatMap(itemColliders))
      this.collidersDirty = false
    }
    const zoom = this.camera.zoom
    const sound = this.hooks.ballSound
    const opts = {
      gravity: GRAVITY_PX / zoom,
      settleSpeed: SETTLE_PX / zoom,
      onImpact: (b: Ball, speed: number) => sound?.bounce((speed * zoom) / 1500, BALL_RADIUS_PX / (b.r * zoom)),
    }
    const steps = Math.ceil(dt / PHYSICS_DT)
    for (let i = 0; i < steps; i++) this.physics.step(dt / steps, opts)
    const view = visibleWorldRect(this.camera, this.width, this.height)
    const margin = view.maxX - view.minX
    this.physics.removeWhere(
      (b) => !b.held && (b.y - b.r > view.maxY || b.x < view.minX - margin || b.x > view.maxX + margin),
    )
  }

  // ---- paint bucket ------------------------------------------------------------

  /**
   * Fill the smallest closed shape around (x, y) with `color`. Clicking a shape already
   * filled with that color removes the fill. One undo step.
   */
  private fillAt(x: number, y: number, color: string): void {
    const target = fillTargetAt(this.scene.getItems(), x, y)
    if (!target || !('size' in target) || target.type === 'connector') return
    if (target.type !== 'stroke' && target.type !== 'shape' && target.type !== 'curve' && target.type !== 'node') return
    const next = { ...target, fill: color }
    if (target.fill === color) delete (next as { fill?: string }).fill
    this.scene.updateItems([next])
  }

  // ---- drop everything (gravity) -----------------------------------------------

  /**
   * Let everything on screen (or just the selection) fall straight down and stack, landing on
   * the ground at the bottom of the view. Animated; one undo step.
   */
  dropItems(): void {
    this.finishReveal()
    this.finishDrop()
    if (this.busy) return
    this.startDrop()
  }

  /** Plan and start the falling animation (no-op if nothing would move). */
  private startDrop(join = false): void {
    const zoom = this.camera.zoom
    const view = visibleWorldRect(this.camera, this.width, this.height)
    const all = this.scene.getItems()
    // Arrows attached to boxes follow their boxes; they neither fall on their own nor hold anything up.
    const follower = (i: SceneItem) => i.type === 'connector' && ('nodeId' in i.from || 'nodeId' in i.to)
    const useSelection = this.selected.size > 0
    const movers = all.filter((i) => !follower(i) && (useSelection ? this.selected.has(i.id) : rectsIntersect(itemBounds(i), view)))
    if (!movers.length) return
    const moverIds = new Set(movers.map((i) => i.id))
    const fixed = all.filter((i) => !moverIds.has(i.id) && !follower(i)).flatMap(itemColliders)
    const floor = view.maxY - DROP_FLOOR_PX / zoom
    const plan = planDrop(
      movers.map((i) => ({ id: i.id, segs: itemColliders(i) })),
      fixed,
      floor,
      DROP_TOUCH_PX / zoom,
    )
    const falling = movers.filter((i) => (plan.get(i.id) ?? 0) > 0.5 / zoom)
    if (!falling.length) return
    const g = DROP_GRAVITY_PX / zoom
    const maxDy = Math.max(...falling.map((i) => plan.get(i.id)!))
    const nodeIds = new Set(falling.filter((i) => i.type === 'node').map((i) => i.id))
    this.drop = {
      start: performance.now(),
      items: falling,
      dy: plan,
      followers: new Set(attachedConnectorIds(all, nodeIds)),
      landed: new Set(),
      g,
      duration: Math.sqrt((2 * maxDy) / g) * 1000,
      join,
    }
    this.committedDirty = true
    this.requestRender()
  }

  /** Arrows attached to falling boxes, re-routed to where the boxes are this frame. */
  private dropFollowers(dropping: { item: SceneItem; dy: number }[] | null): SceneItem[] {
    if (!dropping || !this.drop?.followers.size) return []
    const nodes = dropping.filter((d) => d.item.type === 'node').map((d) => transformItem(d.item, translation(0, d.dy)))
    return this.withConnectors(nodes).filter((i) => i.type === 'connector')
  }

  /** Land everything now and commit the move (one undo step). */
  private finishDrop(): void {
    const d = this.drop
    if (!d) return
    this.drop = null // before updating, so the scene change doesn't cancel it
    const current = new Set(this.scene.getItems())
    const moved = d.items.filter((i) => current.has(i)).map((i) => transformItem(i, translation(0, d.dy.get(i.id)!)))
    this.committedDirty = true
    if (moved.length) this.scene.updateItems(this.withConnectors(moved), { joinPrevious: d.join })
    else this.requestRender()
  }

  /** How far each falling item has dropped so far; plays a thud as each one lands. */
  private dropFrame(now: number): { item: SceneItem; dy: number }[] {
    const d = this.drop!
    const t = (now - d.start) / 1000
    const fallen = (d.g * t * t) / 2
    const zoom = this.camera.zoom
    return d.items.map((item) => {
      const total = d.dy.get(item.id)!
      if (fallen >= total && !d.landed.has(item.id)) {
        d.landed.add(item.id)
        const speed = Math.sqrt(2 * d.g * total) * zoom // px/s at impact
        this.hooks.ballSound?.bounce(Math.min(1, speed / 1800), 0.55)
      }
      return { item, dy: Math.min(total, fallen) }
    })
  }

  // ---- cannon toy --------------------------------------------------------------

  private isOverCannon(sx: number, sy: number): boolean {
    if (!this.cannon) return false
    const [cx, cy] = worldToScreen(this.camera, this.cannon.x, this.cannon.y)
    return Math.hypot(sx - cx, sy - cy) <= CANNON_GRAB_PX
  }

  private fireCannon(): void {
    const c = this.cannon
    if (!c) return
    const zoom = this.camera.zoom
    const [x, y] = muzzle(c, zoom)
    const [vx, vy] = launchVelocity(c, zoom)
    if (this.bombs.length >= 20) this.bombs.shift()
    this.bombs.push({ id: this.bombId++, x, y, vx, vy, r: BOMB_RADIUS_PX / zoom })
    this.hooks.cannonSound?.fire()
    this.requestRender()
  }

  /** The item a bomb at (x, y) touches, topmost first. */
  private bombTarget(x: number, y: number, r: number): string | null {
    this.targets ??= this.scene.getItems().map((item) => ({ item, b: itemBounds(item) }))
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const { item, b } = this.targets[i]
      if (x < b.minX - r || x > b.maxX + r || y < b.minY - r || y > b.maxY + r) continue
      if (this.editing && this.editing.item.id === item.id) continue
      if (itemHitTest(item, x, y, r)) return item.id
    }
    return null
  }

  private get cannonOut(): boolean {
    return this.tool === 'cannon' && this.cannon !== null
  }

  /**
   * Advance the cannon toys to now: the cannon dropping onto its ground, planes flying (or
   * falling), and bombs — a bomb that touches a plane shoots it down; one that touches a drawn
   * item blows the item up (one undo step per frame).
   */
  private stepCannonToys(now: number): void {
    const dt = this.lastToyTime ? Math.min(0.05, (now - this.lastToyTime) / 1000) : 0
    this.lastToyTime = now
    const zoom = this.camera.zoom
    const g = BOMB_GRAVITY_PX / zoom
    const view = visibleWorldRect(this.camera, this.width, this.height)
    const px = 1 / zoom // one screen pixel in world units

    if (this.cannon?.falling) {
      const floor = view.maxY - 80 * px // ground just above the bottom toolbar
      fallCannon(this.cannon, dt, g, zoom, floor, (x, y, r) => this.bombTarget(x, y, r) !== null)
    }

    // Planes: only while the cannon is out; ones already going down finish their fall.
    if (!this.cannonOut) this.planes = this.planes.filter((p) => p.down)
    else if (now >= this.nextPlaneAt) {
      this.nextPlaneAt = now + 2200 + Math.random() * 2800
      const top = view.minY + 110 * px // below the top toolbar and hint
      const y = top + Math.random() * (view.maxY - view.minY) * 0.3
      const speed = (90 + Math.random() * 110) * px
      this.planes.push({ id: this.bombId++, x: view.minX - 30 * px, y, baseY: y, vx: speed, vy: 0, t: 0, phase: Math.random() * 6.3, angle: 0, down: false, trail: [] })
    }
    for (const p of this.planes) {
      stepPlane(p, dt, g * 0.5, 8 * px)
      if (p.down) {
        p.trail.push([p.x, p.y])
        if (p.trail.length > 18) p.trail.shift()
      }
    }
    this.planes = this.planes.filter((p) => p.x - 40 * px < view.maxX && p.y - 40 * px < view.maxY)

    const margin = view.maxX - view.minX
    const hits = new Set<string>()
    let booms = 0
    const flying: Bomb[] = []
    for (const b of this.bombs) {
      const hit = stepBomb(b, dt, g, (x, y, r) => {
        const plane = this.planes.find((p) => planeHit(p, x, y, r, zoom))
        if (plane) return plane
        return this.bombTarget(x, y, r)
      })
      if (hit === null) {
        if (b.y - b.r <= view.maxY && b.x >= view.minX - margin && b.x <= view.maxX + margin) flying.push(b)
        continue
      }
      booms++
      this.explode(b.x, b.y, now)
      if (typeof hit === 'string') hits.add(hit)
      else {
        hit.down = true
        hit.vy = -120 * px // a little jolt up, then down it goes
        this.planesDown++
      }
    }
    this.bombs = flying
    if (booms) this.hooks.cannonSound?.boom()
    if (hits.size) {
      // Gravity is on while the cannon is out: whatever stood on the blown-up item falls.
      this.finishDrop() // land anything still falling first (the removal would cancel it)
      this.scene.removeItems(this.withAttached(hits)) // a box takes its arrows with it
      if (this.cannonOut) this.startDrop(true) // one ⌘Z brings back the item and un-drops the rest
    }
  }

  private explode(x: number, y: number, now: number): void {
    this.blasts.push({ x, y, start: now, seed: Math.random() })
    // Nearby balls get blown away.
    const reach = 90 / this.camera.zoom
    for (const ball of this.physics.balls) {
      const dx = ball.x - x
      const dy = ball.y - y
      const d = Math.hypot(dx, dy)
      if (ball.held || d > reach) continue
      const kick = ((1 - d / reach) * 1400) / this.camera.zoom
      ball.vx += (dx / (d || 1)) * kick
      ball.vy += (dy / (d || 1)) * kick - kick * 0.3
    }
  }

  /** Cannon, bombs and explosions in screen px for the renderer. */
  private cannonOverlay(now: number) {
    const cam = this.camera
    const c = this.cannon && this.tool === 'cannon' ? this.cannon : null
    let cannon = null
    if (c) {
      const [x, y] = worldToScreen(cam, c.x, c.y)
      // While aiming, show the whole flight; otherwise just the first stretch.
      const aiming = !!this.aiming?.moved || now < this.aimGuideUntil
      const path = trajectory(c, cam.zoom, aiming ? 2.5 : 0.28).map((p) => worldToScreen(cam, ...p))
      cannon = { x, y, angle: c.angle, power: c.power, aiming, path, score: this.planesDown }
    }
    this.blasts = this.blasts.filter((b) => now - b.start < BLAST_MS)
    return {
      cannon,
      bombs: this.bombs.map((b) => {
        const [x, y] = worldToScreen(cam, b.x, b.y)
        return { x, y, r: b.r * cam.zoom }
      }),
      planes: this.planes.map((p) => {
        const [x, y] = worldToScreen(cam, p.x, p.y)
        return { x, y, angle: p.angle, t: p.t, down: p.down, trail: p.trail.map((q) => worldToScreen(cam, ...q)) }
      }),
      blasts: this.blasts.map((b) => {
        const [x, y] = worldToScreen(cam, b.x, b.y)
        return { x, y, t: (now - b.start) / BLAST_MS, seed: b.seed }
      }),
    }
  }

  private renderNow(): void {
    const now = performance.now()
    if (this.drop && now - this.drop.start >= this.drop.duration + 30) {
      this.dropFrame(now) // last thuds
      this.finishDrop()
    }
    const dropping = this.drop ? this.dropFrame(now) : null
    const toys = this.bombs.length || this.planes.length || this.cannonOut
    if (toys) this.stepCannonToys(now)
    else this.lastToyTime = 0
    if (this.physics.balls.length) this.stepPhysics()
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
    const g = this.selecting
    const transform = g && g.kind !== 'marquee' ? g : null
    const preview = transform ? this.transformPreview(transform) : null
    if (this.committedDirty) {
      const hidden = new Set<string>()
      if (this.editing?.kind === 'text') hidden.add(this.editing.item.id)
      if (transform) for (const i of transform.items) hidden.add(i.id)
      if (preview) for (const id of preview.ids) hidden.add(id)
      if (this.flow?.kind === 'reconnect') hidden.add(this.flow.connId)
      if (this.reveal) hidden.add(this.reveal.item.id) // drawn progressively on top instead
      if (this.drop) {
        for (const i of this.drop.items) hidden.add(i.id)
        for (const id of this.drop.followers) hidden.add(id)
      }
      this.renderer.renderCommitted(this.scene.getItems(), this.camera, {
        faded: this.erasing?.ids,
        hidden,
        hideTextOf: this.editing && this.editing.kind !== 'text' ? this.editing.item.id : null,
      })
      this.committedDirty = false
    }
    // Connection dots: on the box an arrow would attach to while dragging, else on the hovered box.
    let connectionDots: { points: [number, number][]; active: number } | null = null
    let highlight: Rect | null = null
    const f = this.flow
    if (f && f.kind !== 'place' && f.target) {
      const node = this.nodeById(f.target.nodeId)
      if (node) {
        connectionDots = { points: this.nodeDots(node), active: SIDES.indexOf(f.target.side) }
        const [ax, ay] = worldToScreen(this.camera, node.x, node.y)
        const [bx, by] = worldToScreen(this.camera, node.x + node.width, node.y + node.height)
        highlight = { minX: ax, minY: ay, maxX: bx, maxY: by }
      }
    } else if (!f && !this.busy && this.hoverNodeId && this.hover && (this.tool === 'select' || this.tool === 'node') && !this.spaceDown) {
      const node = this.nodeById(this.hoverNodeId)
      if (node) {
        const dot = this.dotAt(...this.hover)
        connectionDots = { points: this.nodeDots(node), active: dot ? SIDES.indexOf(dot.side) : -1 }
      }
    }
    const single = this.singleSelectedConnector()
    const endpointHandles =
      single && !this.busy && single.points.length >= 2
        ? [single.points[0], single.points[single.points.length - 1]].map((p) => worldToScreen(this.camera, ...p))
        : null
    const showEraser = this.tool === 'eraser' && this.hover && !this.panning && !this.spaceDown
    const selRect =
      this.selected.size > 0 && !this.editing && !single ? this.selectionScreenRect(transform?.m) : null
    let marquee: Rect | null = null
    if (g?.kind === 'marquee') {
      const [ax, ay] = worldToScreen(this.camera, ...g.start)
      const [bx, by] = worldToScreen(this.camera, ...g.end)
      marquee = rectFromPoints(ax, ay, bx, by)
    }
    this.renderer.composite(this.camera, {
      draft: this.draft?.item ?? null,
      moving: transform ? { items: transform.items.filter((i) => i.type !== 'connector'), m: transform.m } : null,
      extras: [...(preview?.extras ?? []), ...this.flowDraft(), ...this.dropFollowers(dropping)],
      dropping,
      connectionDots,
      highlight,
      endpointHandles,
      selection: selRect ? { rect: selRect, handles: g?.kind !== 'marquee' && !this.onlyConnectorsSelected() } : null,
      marquee,
      eraser: showEraser && !this.capture ? { x: this.hover![0], y: this.hover![1], r: ERASER_RADIUS_PX } : null,
      capture: this.capture ? { rect: this.captureScreenRect() } : null,
      reveal: revealProgress !== null ? { item: this.reveal!.item, progress: revealProgress } : null,
      balls: this.physics.balls,
      ...this.cannonOverlay(now),
    })
    if (this.bombs.length || this.blasts.length || this.planes.length || this.cannonOut || this.drop) this.requestRender()
    if (revealProgress !== null) this.requestRender() // next animation frame
    if (this.physics.balls.length) this.requestRender()
    else this.lastPhysicsTime = 0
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
      selectionHasNodes: this.selectedItems().some((i) => i.type === 'node'),
      selectionHasConnectors: this.selectedItems().some((i) => i.type === 'connector'),
    })
  }

  private selectedCurve(): CurveItem | null {
    if (this.selected.size !== 1) return null
    const [id] = this.selected
    const item = this.scene.getItems().find((i) => i.id === id)
    return item?.type === 'curve' ? item : null
  }

  private emitTextEdit(): void {
    const ed = this.editing
    if (!ed) return
    const zoom = this.camera.zoom
    if (ed.kind === 'text') {
      const { item } = ed
      const [screenX, screenY] = worldToScreen(this.camera, item.x, item.y)
      this.hooks.onTextEdit({ id: item.id, text: item.text, color: item.color, fontSize: item.fontSize, screenX, screenY, zoom, align: 'left' })
    } else if (ed.kind === 'node') {
      const node = this.nodeById(ed.item.id) ?? ed.item
      const [screenX, screenY] = worldToScreen(this.camera, node.x + node.width / 2, node.y + node.height / 2)
      this.hooks.onTextEdit({
        id: node.id,
        text: node.text,
        color: node.color,
        fontSize: nodeFontSize(node.size),
        screenX,
        screenY,
        zoom,
        align: 'center',
        wrapWidth: nodeTextWidth(node),
      })
    } else {
      const conn = ed.item
      const [screenX, screenY] = worldToScreen(this.camera, ...polylineMidpoint(conn.points))
      this.hooks.onTextEdit({
        id: conn.id,
        text: conn.label,
        color: conn.color,
        fontSize: labelFontSize(conn.size),
        screenX,
        screenY,
        zoom,
        align: 'center',
      })
    }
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
              : this.tool === 'fill'
                ? BUCKET_CURSOR
              : this.tool === 'select'
                ? 'default'
                : this.tool === 'cannon' && (this.overCannon || this.aiming)
                  ? 'pointer'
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
