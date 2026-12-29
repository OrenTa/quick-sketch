import { alignOffsets, type AlignEdge } from './align'
import { canFill, fillTargetAt } from './fill'
import { newId } from './id'
import { cloneItems } from './clone'
import { clampOpacity, cropImage, uncropImage } from './imageCrop'
import { fitRect, screenToWorld, visibleWorldRect, worldToScreen, zoomAt } from './camera'
import { CURVES, curveGeometry, type CurveParams } from './curves'
import { LINE_HEIGHT, fitNodeHeight, fitShapeHeight, isTextBox, labelFontSize, measureLabel, measureText, shapeBox, shapeTextWidth } from './draw'
import {
  DEFAULT_NODE_SIZE,
  STICKY_DEFAULT,
  SIDES,
  flowLineWidth,
  bestSide,
  lockToAxis,
  attachedConnectorIds,
  connectorLabelPoint,
  connectsTo,
  nodeFontSize,
  nodeTextWidth,
  opposite,
  rerouteConnector,
  sideDir,
  sidePoint,
} from './flow'
import {
  constrainShapeEnd,
  itemBounds,
  outlineBounds,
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
import { shapeHeads } from './heads'
import { DEFAULT_ICON_SIZE } from './lineIcons'
import { shapeRoute } from './lineRoute'
import { polygonSamples, recognizeShape } from './recognize'
import { snapPoint, surfaceNormal, type SnapResult } from './snap'
import { highlightWidth } from './strokePath'
import { attachedTo, detach, followAttachments, isLine, makeAttach, samePoint } from './attach'
import { gridStep } from './grid'
import { axisFromAnchor, snapCorner, snapMove, snapResize, type AxisMotion, type CornerSnap, type GridPull, type GuideLine, type SizeMark } from './guides'
import { HANDLE_SIZE, Renderer } from './renderer'
import { BallToy } from './toys/balls'
import { CannonGame } from './toys/cannonGame'
import { PaddleGame } from './toys/paddleGame'
import { MarbleRun, type MarbleTool } from './toys/marbles'
import { LaserPointer } from './toys/laser'
import { SCALE, instrumentFor, itemLength, noteFrequency, type Instrument } from './toys/music'
import { ClearAnimation } from './toys/clearAnimation'
import { DropAnimation } from './toys/dropAnimation'
import type { ToyHost } from './toys/host'
import { Scene } from './scene'
import { textListKind, toggleList, type ListKind } from './textList'
import { IDENTITY, isIdentity, scaleAbout, transformItem, translation, type Affine } from './transform'
import {
  isShapeTool,
  canBeSketchy,
  type Camera,
  type CurveFamily,
  type ConnectorEnd,
  type ConnectorItem,
  type CurveItem,
  type IconItem,
  type IconKind,
  type ImageItem,
  type LineHead,
  type LineRoute,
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
  /** Shared path of the selected lines/arrows (null = mixed); absent when none are selected. */
  selectionRoute: { value: LineRoute | null } | null
  /** Some selected item has an inside that can be colored (box, rectangle, ellipse, icon, closed drawing). */
  selectionFillable: boolean
  /** Ends of the selected lines / arrows: each is the shared head, or null when they differ. Null when no line is selected. */
  selectionHeads: { start: LineHead | null; end: LineHead | null } | null
  /** Selected pictures: shared opacity (null = mixed), and whether exactly one is selected (crop) and it is cropped. Null when no picture is selected. */
  selectionImage: { opacity: number | null; single: boolean; cropped: boolean } | null
  /** Crop mode is on (dragging a rectangle over a picture). */
  cropping: boolean
  /** Size and weight of the selected text items (null where they differ). Null when no text is selected. */
  selectionText: { fontSize: number | null; bold: boolean | null; list: ListKind | null } | null
}

/** Where and how the UI should show the text-editing overlay. */
export interface TextEditState {
  id: string
  text: string
  color: string
  fontSize: number
  bold?: boolean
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
  /** Size and weight for new text. */
  getTextStyle?(): { fontSize: number; bold: boolean }
  /** Shape for new boxes and routing for new arrows. */
  getFlowStyle?(): { shape: NodeShape; routing: LineRoute }
  /** New lines, shapes, boxes and flowchart arrows get the hand-drawn look. */
  isSketchy?(): boolean
  /** Paper color for new sticky notes. */
  getStickyColor?(): string
  /** Which icon the Icon tool places. */
  getIconKind?(): IconKind
  /** Bounciness (0–0.95) for the next ball dropped with the ball tool. */
  getBallBounce?(): number
  /** What a click adds in the marble-run tool. */
  getMarbleTool?(): MarbleTool
  onStateChange(state: EngineState): void
  onTextEdit(edit: TextEditState | null): void
  /** Ask the UI to switch tools (e.g. ⌘A switches to Select). */
  onRequestTool(tool: Tool): void
  /** The document changed: 'items' for content, 'camera' for pan/zoom. Used for autosave. */
  onDocumentChange?(kind: 'items' | 'camera'): void
  /** Bounce sound for the ball toy (also the thud of items landing under gravity): intensity 0–1, pitch ~1. */
  ballSound?: { bounce(intensity: number, pitch: number): void }
  /** Cannon toy sounds: firing and a bomb blowing something up. */
  cannonSound?: { fire(): void; boom(): void }
  /** Musical lines: balls hitting drawn items play notes. */
  isMusical?(): boolean
  noteSound?: { play(freq: number, intensity: number, instrument: Instrument): void }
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
  /** Brush size: line width for strokes/shapes (text has its own size: `setTextStyle`). */
  size?: number
  /** Inside color for boxes, rectangles, ellipses, icons and closed drawings; `null` removes it. */
  fill?: string | null
  /** Hand-drawn look for lines, shapes, boxes and flowchart arrows. */
  sketchy?: boolean
}

/** Safari-only pinch events (not in the TS DOM lib). */
interface GestureEvent extends UIEvent {
  scale: number
  clientX: number
  clientY: number
}

type Draft =
  | { pointerId: number; startTime: number; item: StrokeItem }
  /** `press`: where a rect / ellipse was pressed, until the pointer really moves (a click draws nothing). */
  | { pointerId: number; startTime: number; item: ShapeItem; press?: [number, number] }

const FIT_PADDING = 48
/** Room around a freshly added diagram, so the bars at the top and bottom don't cover it. */
const DIAGRAM_PADDING = 84
const ERASER_RADIUS_PX = 10
/** Shapes smaller than this on screen are treated as accidental clicks and dropped. */
const MIN_SHAPE_PX = 3
/** Shape pen: strokes smaller than this on screen stay freehand (dots, ticks). */
const MIN_RECOGNIZE_PX = 24
/** How close (screen px) a moving item must get to an alignment before it jumps onto it. */
const GUIDE_SNAP_PX = 6
/** Rectangle corners go onto page grid dots within this many screen px (at 100% and below: always). */
const GRID_SNAP_PX = 12

/** Click tolerance for selecting thin lines, in CSS px. */
const SELECT_SLOP_PX = 6
/** Visual gap between items and the selection outline, in CSS px. */
const SELECTION_PAD_PX = 6
const MIN_SCALE = 0.05
/** New curves fill this fraction of the shorter viewport side. */
const CURVE_VIEW_FRACTION = 0.62
const DUPLICATE_OFFSET_PX = 16
/** Line ends snap to boxes and lines within this many CSS px. */
const SNAP_PX = 10

type Corner = 'nw' | 'ne' | 'sw' | 'se'

/** Paint-bucket cursor (hot spot at the drip). */
const BUCKET_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1e1e1e" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M11 3 3.5 10.5a1.5 1.5 0 0 0 0 2.1l5.9 5.9a1.5 1.5 0 0 0 2.1 0L19 11z" fill="#fff"/><path d="M8 6.5 5 3.5"/><path d="M19 11c1.5 2 2.5 3.5 2.5 4.7a2 2 0 0 1-4 0c0-1.2 1-2.7 1.5-4.7z" fill="#1e1e1e"/></svg>',
)}") 19 20, crosshair`

/** Gap between a box and one quick-added from its connection dot (world units). */
const QUICK_ADD_GAP = 72
/** Connection dots appear when the pointer is this close to a box (CSS px). */
const NODE_HOVER_MARGIN_PX = 24
const DOT_HIT_PX = 9

type Editing =
  | { kind: 'text'; item: TextItem; isNew: boolean }
  | { kind: 'node'; item: NodeItem }
  | { kind: 'label'; item: ConnectorItem }
  | { kind: 'shape'; item: ShapeItem }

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
  | {
      kind: 'move'
      pointerId: number
      start: [number, number]
      items: SceneItem[]
      m: Affine
      clickedId: string | null
      /** Bounds of the moving items at the start, and of everything nearby they can line up with. */
      rect: Rect | null
      targets: Rect[]
      guides: GuideLine[]
    }
  | {
      kind: 'resize'
      pointerId: number
      anchor: [number, number]
      corner: [number, number]
      items: SceneItem[]
      m: Affine
      /** Keep aspect ratio regardless of Shift (selections containing text). */
      forceUniform: boolean
      /** How the selection's bounds grow with the scale (for alignment glue), or null with nothing to line up with. */
      motion: { x: AxisMotion; y: AxisMotion } | null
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
  /** Dragging an end of the selected line/arrow. */
  private lineDrag: { pointerId: number; item: ShapeItem; which: 'start' | 'end'; end: [number, number] } | null = null
  /** Placing an icon: click for the default size, drag to size it. */
  private iconDrag: { pointerId: number; start: [number, number]; end: [number, number]; icon: IconKind } | null = null
  /** Drawing/resizing a rect, ellipse, box or icon: what it can line up with, and the guides showing right now. */
  private glueTargets: Rect[] = []
  private glue: { guides: GuideLine[]; sizes: SizeMark[] } | null = null
  /** The snap a line end would land on right now (shown as a ring). */
  private snapHint: SnapResult | null = null
  /** Where the first corner of a new rectangle / ellipse would go (shown while hovering). */
  private cornerHint: CornerSnap | null = null
  // Toys (not part of the document): bouncy balls, gravity, the cannon game.
  private balls: BallToy
  private drop: DropAnimation
  private clearFx: ClearAnimation
  private cannonGame: CannonGame
  private paddleGame: PaddleGame
  private marbles: MarbleRun
  private laser: LaserPointer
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
  /** The area capture running right now is for cropping a picture. */
  private cropping = false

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
    const host: ToyHost = {
      camera: () => this.camera,
      view: () => visibleWorldRect(this.camera, this.width, this.height),
      items: () => this.scene.getItems(),
      requestRender: () => this.requestRender(),
    }
    this.balls = new BallToy({
      ...host,
      nextBounce: () => hooks.getBallBounce?.(),
      bounceSound: (intensity, pitch) => hooks.ballSound?.bounce(intensity, pitch),
      musical: () => hooks.isMusical?.() ?? false,
      note: (item, intensity) => hooks.noteSound?.play(noteFrequency(itemLength(item)), intensity, instrumentFor(item.color)),
      bodies: () => this.marbles.bodies(),
    })
    this.marbles = new MarbleRun({
      ...host,
      toolActive: () => this.tool === 'marble',
      spawn: (x, y, o) => this.balls.spawn(x, y, o),
      ring: (note, intensity) => hooks.noteSound?.play(SCALE[note], intensity, 'bell'),
    })
    this.laser = new LaserPointer(host)
    this.drop = new DropAnimation({
      ...host,
      selected: () => this.selected,
      withConnectors: (items) => this.withConnectors(items),
      commit: (items, join) => this.scene.updateItems(items, { joinPrevious: join }),
      invalidate: () => {
        this.committedDirty = true
        this.requestRender()
      },
      thud: (intensity) => hooks.ballSound?.bounce(intensity, 0.55),
    })
    this.clearFx = new ClearAnimation({
      ...host,
      pop: () => hooks.ballSound?.bounce(0.35, 1.7 + Math.random() * 0.6),
      boom: () => hooks.cannonSound?.boom(),
    })
    this.cannonGame = new CannonGame({
      ...host,
      toolActive: () => this.tool === 'cannon',
      editingId: () => this.editing?.item.id ?? null,
      fireSound: () => hooks.cannonSound?.fire(),
      boomSound: () => hooks.cannonSound?.boom(),
      destroy: (ids) => {
        // Gravity is on while the cannon is out: whatever stood on the blown-up item falls,
        // in the same undo step as the explosion.
        this.drop.finish() // land anything still falling first (the removal would cancel it)
        this.scene.removeItems(this.withAttached(ids)) // a box takes its arrows with it
        if (this.tool === 'cannon') this.drop.start(true)
      },
      blast: (x, y) => this.balls.blast(x, y),
      settle: () => {
        this.drop.finish()
        this.drop.start()
      },
      cursorChanged: () => this.updateCursor(),
    })
    this.paddleGame = new PaddleGame({
      ...host,
      toolActive: () => this.tool === 'paddle',
      editingId: () => this.editing?.item.id ?? null,
      pop: (ids, join) => this.scene.removeItems(this.withAttached(ids), { joinPrevious: join }),
      popSound: () => hooks.ballSound?.bounce(0.55, 1.9 + Math.random() * 0.6),
      tock: (intensity, pitch) => hooks.ballSound?.bounce(intensity, pitch),
    })
    this.scene.onChange = () => {
      // Toys react to the drawing as it is now; a fall in progress is abandoned (items stay put).
      this.balls.sceneChanged()
      this.cannonGame.sceneChanged()
      this.paddleGame.sceneChanged()
      this.drop.cancel()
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
    if (tool !== 'marble' && this.tool === 'marble') this.marbles.toolLeft()
    this.tool = tool
    this.snapHint = null
    this.cornerHint = null
    if (tool !== 'select') this.setSelection([])
    this.cannonGame.toolChanged(tool === 'cannon', !this.busy)
    this.paddleGame.toolChanged(tool === 'paddle')
    if (tool !== 'laser') this.laser.clear()
    this.updateCursor()
  }

  // ---- math curves -------------------------------------------------------------

  /** Add a curve in the middle of the view, select it, and animate it drawing itself. */
  addCurve(family: CurveFamily, params: CurveParams, rainbow: boolean): void {
    this.finishReveal()
    this.drop.finish()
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
    this.drop.finish()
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
    // Toys belong to the moment, not the sketch.
    this.balls.clear()
    this.clearFx.cancel()
    this.cannonGame.reset()
    this.paddleGame.reset()
    this.marbles.clear()
    this.laser.clear()
    this.drop.cancel()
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
      if (change.fill !== undefined && this.canFillItem(next)) {
        if (change.fill) next = { ...next, fill: change.fill } as SceneItem
        else {
          const { fill: _removed, ...rest } = next as SceneItem & { fill?: string }
          next = rest as SceneItem
        }
      }
      if (change.sketchy !== undefined && canBeSketchy(next)) {
        const { sketchy: _old, ...rest } = next
        next = (change.sketchy ? { ...rest, sketchy: true } : rest) as SceneItem
      }
      if (change.size !== undefined) {
        if (next.type === 'text') {
          // Text keeps its own size (Text size picker).
        } else if (next.type === 'node') {
          next = fitNodeHeight({ ...next, size: change.size }) // bigger text may need a taller box
        } else if (next.type === 'connector') {
          next = { ...next, size: change.size, ...measureLabel(next.label, change.size) }
        } else if (next.type === 'stroke' && next.highlight) {
          next = { ...next, size: highlightWidth(change.size) } // keeps its marker look
        } else {
          next = { ...next, size: change.size } as SceneItem
        }
      }
      return next
    })
    this.scene.updateItems(this.withConnectors(updated))
  }

  /**
   * Change the size / boldness of the selected text items and of the text being typed.
   * One undo step for the selection; the text being typed just updates its overlay.
   */
  setTextStyle(change: { fontSize?: number; bold?: boolean }): void {
    const restyle = (item: TextItem): TextItem => {
      const fontSize = change.fontSize ?? item.fontSize
      const bold = change.bold ?? !!item.bold
      const { bold: _b, ...rest } = item
      return { ...rest, fontSize, ...(bold ? { bold: true } : {}), ...measureText(item.text, fontSize, bold) }
    }
    const ed = this.editing
    if (ed?.kind === 'text') {
      const item = restyle(ed.item)
      // Keep the first line's middle where it was, so the text grows around the click point.
      const oldLh = ed.item.fontSize * LINE_HEIGHT
      const newLh = item.fontSize * LINE_HEIGHT
      this.editing = { ...ed, item: { ...item, y: ed.item.y + (oldLh - newLh) / 2 } }
      this.emitTextEdit()
      return
    }
    if (this.busy) return
    const changed = this.selectedItems()
      .filter((i): i is TextItem => i.type === 'text')
      .map(restyle)
    if (changed.length) this.scene.updateItems(changed)
  }

  /**
   * Turn every line of the selected text items into a bullet / numbered list, or back to plain
   * lines when they all already are that kind of list. One undo step.
   */
  setTextList(kind: ListKind): void {
    if (this.busy) return
    const texts = this.selectedItems().filter((i): i is TextItem => i.type === 'text')
    if (!texts.length) return
    const off = texts.every((t) => textListKind(t.text) === kind)
    const changed = texts.map((t) => {
      // Toggling twice flips each item to the wanted state (on for all, or off for all).
      let next = toggleList({ text: t.text, start: 0, end: t.text.length }, kind).text
      if ((textListKind(next) === kind) === off) next = toggleList({ text: next, start: 0, end: next.length }, kind).text
      return { ...t, text: next, ...measureText(next, t.fontSize, t.bold) }
    })
    this.scene.updateItems(changed)
  }

  /** Can this item have an inside color? */
  private canFillItem(item: SceneItem): boolean {
    return item.type === 'icon' || canFill(item)
  }

  /** Remove every marble-run machine (elevators, seesaws, wheels). */
  clearMarbleParts(): void {
    this.marbles.clearParts()
  }

  /** Set the ends (arrowhead, bar, dot, …) of the selected lines, arrows and flowchart arrows. */
  setLineHeads(change: { start?: LineHead; end?: LineHead }): void {
    if (this.busy) return
    const changed: SceneItem[] = []
    for (const item of this.selectedItems()) {
      if (item.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow')) {
        const cur = shapeHeads(item)
        changed.push({ ...item, startHead: change.start ?? cur.start, endHead: change.end ?? cur.end })
      } else if (item.type === 'connector') {
        changed.push({
          ...item,
          startHead: change.start ?? item.startHead ?? 'none',
          endHead: change.end ?? item.endHead ?? 'triangle',
        })
      }
    }
    if (changed.length) this.scene.updateItems(changed)
  }

  /** Snap for a line end near a world point (⌥ held = free). Items in `exclude` are ignored. */
  private snapAt(wx: number, wy: number, altKey: boolean, exclude?: ReadonlySet<string>): SnapResult | null {
    if (altKey) return null
    return snapPoint(this.scene.getItems(), [wx, wy], SNAP_PX / this.camera.zoom, exclude)
  }

  private singleSelectedLine(): ShapeItem | null {
    if (this.selected.size !== 1) return null
    const [item] = this.selectedItems()
    return item?.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow') ? item : null
  }

  /** The end of the single selected line/arrow under a screen point. */
  private lineEndAt(sx: number, sy: number): 'start' | 'end' | null {
    const line = this.singleSelectedLine()
    if (!line) return null
    const ends: ['start' | 'end', number, number][] = [
      ['start', line.x1, line.y1],
      ['end', line.x2, line.y2],
    ]
    for (const [which, x, y] of ends) {
      const [px, py] = worldToScreen(this.camera, x, y)
      if (Math.hypot(px - sx, py - sy) <= DOT_HIT_PX) return which
    }
    return null
  }

  /** The line being reshaped, with the dragged end at its (snapped) position. */
  private draggedLine(): ShapeItem | null {
    const d = this.lineDrag
    if (!d) return null
    return this.withEndNormals(d.which === 'start' ? { ...d.item, x1: d.end[0], y1: d.end[1] } : { ...d.item, x2: d.end[0], y2: d.end[1] })
  }

  /**
   * A line/arrow with the surface directions at its ends refreshed (what each end touches now),
   * so curved and broken lines meet those surfaces at right angles. Other items pass through.
   */
  private withEndNormals(item: ShapeItem): ShapeItem {
    if (item.shape !== 'line' && item.shape !== 'arrow') return item
    const items = this.scene.getItems()
    const tol = 1.5 / this.camera.zoom
    const exclude = new Set([item.id])
    const a: [number, number] = [item.x1, item.y1]
    const b: [number, number] = [item.x2, item.y2]
    const na = surfaceNormal(items, a, b, tol, exclude)
    const nb = surfaceNormal(items, b, a, tol, exclude)
    const { startNormal: _s, endNormal: _e, ...rest } = item
    return { ...rest, ...(na ? { startNormal: na } : {}), ...(nb ? { endNormal: nb } : {}) }
  }

  /** The icon being placed (click = default size, drag = sized square), or null for a stray drag. */
  private placingIcon(): IconItem | null {
    const d = this.iconDrag
    if (!d) return null
    const { color, size } = this.hooks.getBrush()
    const [ax, ay] = d.start
    const [bx, by] = d.end
    const dragged = Math.hypot(bx - ax, by - ay) * this.camera.zoom > 10
    const side = dragged ? Math.max(Math.abs(bx - ax), Math.abs(by - ay)) : DEFAULT_ICON_SIZE
    const x = dragged ? (bx >= ax ? ax : ax - side) : ax - side / 2
    const y = dragged ? (by >= ay ? ay : ay - side) : ay - side / 2
    return { id: newId(), type: 'icon', icon: d.icon, color, size, x, y, width: side, height: side }
  }

  /**
   * Add pictures (already stored) as one undo step, centered on `at` (screen px) or the view.
   * Retina screenshots show at their real on-screen size; anything bigger than ~70% of the
   * view is scaled down to fit. Several images cascade slightly.
   */
  addImages(images: { assetId: string; width: number; height: number }[], at?: [number, number]): void {
    if (images.length === 0) return
    this.finishReveal()
    this.drop.finish()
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
    const copies = cloneItems(this.selectedItems(), d, d)
    this.scene.addItems(copies)
    this.setSelection(copies.map((c) => c.id))
  }

  // ---- stamps ----------------------------------------------------------------------

  /**
   * Add a saved stamp (or any group of items): fresh copies centered in the view, as one undo
   * step, selected and ready to move. Switches to Select.
   */
  insertItems(items: readonly SceneItem[]): void {
    if (this.busy || items.length === 0) return
    const b = unionRects(items.map(itemBounds))
    if (!b) return
    const view = visibleWorldRect(this.camera, this.width, this.height)
    const dx = (view.minX + view.maxX) / 2 - (b.minX + b.maxX) / 2
    const dy = (view.minY + view.maxY) / 2 - (b.minY + b.maxY) / 2
    const copies = cloneItems(items, dx, dy)
    if (!copies.length) return
    this.scene.addItems(copies)
    if (this.tool !== 'select') {
      this.tool = 'select'
      this.hooks.onRequestTool('select')
      this.updateCursor()
    }
    this.setSelection(copies.map((c) => c.id))
  }

  /**
   * Add a whole diagram: in the middle of the view when that spot is free, otherwise right of
   * everything already drawn. The view moves (and zooms out if needed) to show all of it.
   */
  insertDiagram(items: readonly SceneItem[]): boolean {
    if (this.busy) return false
    const existing = this.scene.getItems().map(itemBounds)
    this.insertItems(items.map((i) => (canBeSketchy(i) ? { ...i, ...this.sketchyFlag() } : i)))
    let added = this.selectedItems()
    let b = unionRects(added.map(itemBounds))
    if (!b) return false
    const taken = unionRects(existing)
    if (taken && existing.some((r) => rectsIntersect(r, b!))) {
      const m = translation(taken.maxX + 80 - b.minX, (taken.minY + taken.maxY) / 2 - (b.minY + b.maxY) / 2)
      const moved = added.map((i) => transformItem(i, m))
      this.scene.updateItems(this.withConnectors(moved), { joinPrevious: true })
      added = this.selectedItems()
      b = unionRects(added.map(itemBounds))!
    }
    const view = visibleWorldRect(this.camera, this.width, this.height)
    const margin = DIAGRAM_PADDING / this.camera.zoom
    if (b.minX < view.minX + margin || b.maxX > view.maxX - margin || b.minY < view.minY + margin || b.maxY > view.maxY - margin) {
      this.setCamera(fitRect(b, this.width, this.height, DIAGRAM_PADDING))
    }
    return true
  }

  // ---- pictures ----------------------------------------------------------------------

  /** Make the selected pictures see-through (1 = solid). Pass the same `coalesceKey` while a slider drags. */
  setImageOpacity(opacity: number, coalesceKey?: string): void {
    if (this.busy) return
    const v = clampOpacity(opacity)
    const changed = this.selectedItems()
      .filter((i): i is ImageItem => i.type === 'image' && (i.opacity ?? 1) !== v)
      .map((i) => {
        const { opacity: _o, ...rest } = i
        return v >= 1 ? rest : { ...rest, opacity: v }
      })
    if (changed.length) this.scene.updateItems(changed, { coalesceKey })
  }

  /** Crop mode for the one selected picture: the user drags a rectangle over it. Esc cancels. */
  startCrop(): boolean {
    const [item] = this.selectedItems()
    if (this.selected.size !== 1 || item?.type !== 'image') return false
    const started = this.startAreaCapture((area) => {
      this.cropping = false
      this.emitState()
      const img = this.itemById(item.id)
      if (!area || img?.type !== 'image') return
      const next = cropImage(img, area, 4 / this.camera.zoom)
      if (next) this.scene.updateItems(this.withConnectors([next]))
    })
    if (started) {
      this.cropping = true
      this.emitState()
    }
    return started
  }

  /** Show the whole of the selected pictures again. One undo step. */
  resetCrop(): void {
    if (this.busy) return
    const changed = this.selectedItems()
      .filter((i): i is ImageItem => i.type === 'image' && !!i.crop)
      .map(uncropImage)
    if (changed.length) this.scene.updateItems(this.withConnectors(changed))
  }

  private selectionImageState(): EngineState['selectionImage'] {
    const images = this.selectedItems().filter((i): i is ImageItem => i.type === 'image')
    if (!images.length) return null
    const o = images[0].opacity ?? 1
    return {
      opacity: images.every((i) => (i.opacity ?? 1) === o) ? o : null,
      single: this.selected.size === 1,
      cropped: images.some((i) => !!i.crop),
    }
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

  /** Make the selected lines, arrows and flowchart arrows straight, curved or right-angled. One undo step. */
  setLineRoute(route: LineRoute): void {
    if (this.busy) return
    const changed: SceneItem[] = []
    for (const item of this.selectedItems()) {
      if (item.type === 'connector' && (item.routing !== route || item.laidOut)) {
        const { laidOut: _dropped, ...rest } = item // picking a line shape means its automatic route
        changed.push({ ...rest, routing: route })
      }
      else if (item.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow') && shapeRoute(item) !== route) {
        const { route: _old, ...rest } = this.withEndNormals(item)
        changed.push(route === 'straight' ? rest : { ...rest, route })
      }
    }
    if (changed.length) this.scene.updateItems(this.withConnectors(changed))
  }

  private itemById(id: string): SceneItem | undefined {
    return this.scene.getItems().find((i) => i.id === id)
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
    return this.withStuckLines(out)
  }

  /**
   * Lines/arrows stuck to things: ends follow items that changed (the line stretches), in the same
   * undo step. A changed line whose stuck end was moved away from an unchanged item comes loose.
   */
  private withStuckLines(changed: SceneItem[]): SceneItem[] {
    const changedById = new Map(changed.map((i) => [i.id, i]))
    const scene = new Map(this.scene.getItems().map((i) => [i.id, i]))
    const latest = (id: string) => changedById.get(id) ?? scene.get(id)
    const out = changed.map((item) => {
      if (!isLine(item) || (!item.startAttach && !item.endAttach)) return item
      const before = scene.get(item.id)
      let next = item
      for (const which of ['start', 'end'] as const) {
        const a = which === 'start' ? item.startAttach : item.endAttach
        if (!a || changedById.has(a.itemId) || !before || before.type !== 'shape') continue
        // Its item stayed put: an end that moved (the line was dragged on its own) lets go.
        const was: [number, number] = which === 'start' ? [before.x1, before.y1] : [before.x2, before.y2]
        const now: [number, number] = which === 'start' ? [item.x1, item.y1] : [item.x2, item.y2]
        if (!samePoint(was, now)) next = detach(next, which)
      }
      return followAttachments(next, latest)
    })
    const ids = new Set(changedById.keys())
    for (const item of scene.values()) {
      if (!changedById.has(item.id) && isLine(item) && attachedTo(item, ids)) out.push(followAttachments(item, latest))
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

  private flowStyle(): { shape: NodeShape; routing: LineRoute } {
    return this.hooks.getFlowStyle?.() ?? { shape: 'process', routing: 'elbow' }
  }

  /** `{ sketchy: true }` when new items should get the hand-drawn look, else nothing. */
  private sketchyFlag(): { sketchy?: true } {
    return this.hooks.isSketchy?.() ? { sketchy: true } : {}
  }

  private makeConnector(from: ConnectorEnd, to: ConnectorEnd, style: { color: string; size: number }): ConnectorItem {
    return {
      ...this.sketchyFlag(),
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
    const base = { id: newId(), type: 'node' as const, shape, color: style.color, size: style.size, x: cx - width / 2, y: cy - height / 2, width, height, text: '' }
    if (shape === 'sticky') return { ...base, fill: this.hooks.getStickyColor?.() ?? STICKY_DEFAULT }
    return { ...base, ...this.sketchyFlag() }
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
    if (this.busy) return
    this.clearFx.cancel()
    this.scene.undo()
  }

  redo(): void {
    if (this.busy) return
    this.clearFx.cancel()
    this.scene.redo()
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
    if (ed.kind === 'shape') {
      const cur = this.itemById(ed.item.id)
      if (cur && isTextBox(cur) && trimmed !== (cur.text ?? '')) {
        const { text: _old, ...rest } = cur
        const next: ShapeItem = trimmed ? fitShapeHeight({ ...rest, text: trimmed }) : rest
        this.scene.updateItems(this.withConnectors([next]))
      }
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
      this.scene.addItem({ ...item, text: trimmed, ...measureText(trimmed, item.fontSize, item.bold) })
    } else if (trimmed !== item.text || !sameTextStyle(item, this.scene.getItems().find((i) => i.id === item.id))) {
      this.scene.updateItem({ ...item, text: trimmed, ...measureText(trimmed, item.fontSize, item.bold) })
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
      this.lineDrag !== null ||
      this.iconDrag !== null ||
      this.balls.holding ||
      this.marbles.dragging ||
      this.cannonGame.isAiming
    )
  }

  private onPointerDown = (e: PointerEvent) => {
    this.finishReveal()
    this.drop.finish()
    if (this.draft || this.erasing || this.selecting || this.panning || this.flow || this.lineDrag || this.iconDrag) return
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
      const which = this.lineEndAt(sx, sy)
      const line = this.singleSelectedLine()
      if (which && line) {
        e.preventDefault()
        this.canvas.setPointerCapture(e.pointerId)
        this.lineDrag = { pointerId: e.pointerId, item: line, which, end: which === 'start' ? [line.x1, line.y1] : [line.x2, line.y2] }
        this.committedDirty = true
        this.requestRender()
        return
      }
      this.beginSelectGesture(e, sx, sy, wx, wy)
      return
    }

    if (this.tool === 'icon') {
      this.canvas.setPointerCapture(e.pointerId)
      this.iconDrag = { pointerId: e.pointerId, start: [wx, wy], end: [wx, wy], icon: this.hooks.getIconKind?.() ?? 'user' }
      this.glueTargets = this.alignTargets()
      this.glue = null
      this.requestRender()
      return
    }

    if (this.tool === 'node' || this.tool === 'sticky') {
      this.canvas.setPointerCapture(e.pointerId)
      const shape = this.tool === 'sticky' ? 'sticky' : this.flowStyle().shape
      this.flow = { kind: 'place', pointerId: e.pointerId, start: [wx, wy], end: [wx, wy], shape }
      this.glueTargets = this.alignTargets()
      this.glue = null
      this.requestRender()
      return
    }

    if (this.tool === 'text') {
      // preventDefault stops the browser moving focus away from the overlay we're about to show.
      e.preventDefault()
      this.beginTextEdit(wx, wy, color)
      return
    }

    if (this.tool === 'ball') {
      this.balls.grab(e.pointerId, wx, wy, e.timeStamp)
      this.canvas.setPointerCapture(e.pointerId)
      return
    }

    if (this.tool === 'fill') {
      this.fillAt(wx, wy, color)
      return
    }

    if (this.tool === 'cannon') {
      if (this.cannonGame.pointerDown(e.pointerId, sx, sy)) this.canvas.setPointerCapture(e.pointerId)
      return
    }

    if (this.tool === 'paddle') {
      this.paddleGame.pointerDown()
      return
    }

    if (this.tool === 'laser') {
      this.laser.down(e.pointerId, wx, wy, performance.now())
      this.canvas.setPointerCapture(e.pointerId)
      return
    }

    if (this.tool === 'marble' && this.marbles.pointerDown(e.pointerId, sx, sy)) {
      this.canvas.setPointerCapture(e.pointerId)
      this.updateCursor()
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
      // Lines and arrows start exactly on a nearby box, line end or edge (⌥ = free).
      const lineTool = this.tool === 'line' || this.tool === 'arrow'
      const snap = lineTool ? this.snapAt(wx, wy, e.altKey) : null
      // Rectangles and ellipses start in line with other items or on the page grid (⌥ = free).
      this.glueTargets = lineTool ? [] : this.alignTargets(undefined, true)
      const corner = lineTool || e.altKey ? null : this.cornerAt(wx, wy)
      const [x1, y1] = snap?.point ?? corner?.point ?? [wx, wy]
      this.snapHint = null
      this.cornerHint = null
      this.glue = null
      this.draft = {
        pointerId: e.pointerId,
        startTime: e.timeStamp,
        item: { id, type: 'shape', shape: this.tool, color, size, x1, y1, x2: x1, y2: y1, ...this.sketchyFlag() },
        ...(lineTool ? {} : { press: [wx, wy] as [number, number] }),
      }
      // A line/arrow that starts on a box, shape, icon… stays stuck to it.
      const startAttach = snap ? makeAttach(this.itemById(snap.itemId), snap.point) : null
      if (startAttach) this.draft.item.startAttach = startAttach
    } else {
      this.draft = {
        pointerId: e.pointerId,
        startTime: e.timeStamp,
        item:
          this.tool === 'highlighter'
            ? { id, type: 'stroke', color, size: highlightWidth(size), highlight: true, points: [[wx, wy, 0]] }
            : { id, type: 'stroke', color, size, points: [[wx, wy, 0]] },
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
    if (this.lineDrag && e.pointerId === this.lineDrag.pointerId) {
      const d = this.lineDrag
      const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
      const [fx, fy] = d.which === 'start' ? [d.item.x2, d.item.y2] : [d.item.x1, d.item.y1]
      const snap = e.shiftKey ? null : this.snapAt(wx, wy, e.altKey, new Set([d.item.id]))
      this.snapHint = snap
      d.end = snap?.point ?? (e.shiftKey ? constrainShapeEnd('line', fx, fy, wx, wy) : [wx, wy])
      this.requestRender()
      return
    }
    if (this.iconDrag && e.pointerId === this.iconDrag.pointerId) {
      const d = this.iconDrag
      const [bx, by] = screenToWorld(this.camera, ...this.local(e))
      const [ax, ay] = d.start
      // Same 10 px "is it a drag" rule as placingIcon; icons are square, so glue keeps them square.
      const dragged = Math.hypot(bx - ax, by - ay) * this.camera.zoom > 10
      this.glue = null
      d.end = dragged ? this.glueCorner(ax, ay, bx, by, 0, true, e.altKey) : [bx, by]
      this.requestRender()
      return
    }
    if (this.tool === 'cannon' && this.cannonGame.pointerMove(e.pointerId, ...this.local(e))) return
    if (this.tool === 'paddle' && !this.panning) this.paddleGame.pointerMove(screenToWorld(this.camera, ...this.local(e))[0])
    if (this.tool === 'laser') {
      this.requestRender() // the pointer dot follows the mouse
      if (this.laser.move(e.pointerId, ...screenToWorld(this.camera, ...this.local(e)), performance.now())) return
    }
    if (this.tool === 'marble' && !this.draft) {
      const was = this.marbles.wantsPointer
      const used = this.marbles.pointerMove(e.pointerId, ...this.local(e))
      if (was !== this.marbles.wantsPointer) this.updateCursor()
      if (used) return
    }
    if (this.balls.drag(e.pointerId, ...screenToWorld(this.camera, ...this.local(e)), e.timeStamp)) return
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
      if (f.kind === 'place') {
        // A box dragged out to size: its edges, center and size stick to nearby things (⌥ = free).
        this.glue = null
        const [ax, ay] = f.start
        if (Math.hypot(wx - ax, wy - ay) * this.camera.zoom > 8) {
          f.end = this.glueCorner(ax, ay, wx, wy, flowLineWidth(this.hooks.getBrush().size), false, e.altKey)
        }
      } else if (f.kind === 'connect') {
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
    // Line / arrow tool: preview where the first point would snap.
    if ((this.tool === 'line' || this.tool === 'arrow') && !this.busy && !this.panning && !this.spaceDown) {
      const [wx, wy] = screenToWorld(this.camera, ...this.hover)
      const hint = this.snapAt(wx, wy, e.altKey)
      if (hint?.point[0] !== this.snapHint?.point[0] || hint?.point[1] !== this.snapHint?.point[1]) {
        this.snapHint = hint
        this.requestRender()
      }
    }
    // Rectangle / ellipse tool: preview where the first corner would go.
    if ((this.tool === 'rect' || this.tool === 'ellipse') && !this.busy && !this.panning && !this.spaceDown) {
      this.glueTargets = this.alignTargets(undefined, true)
      const corner = e.altKey ? null : this.cornerAt(...screenToWorld(this.camera, ...this.hover))
      this.cornerHint = corner
      this.requestRender()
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
        const lineTool = item.shape === 'line' || item.shape === 'arrow'
        if ('press' in this.draft && this.draft.press) {
          // The first corner may have jumped to the grid: wait for a real drag before stretching from it.
          const [px, py] = this.draft.press
          if (Math.hypot(wx - px, wy - py) * this.camera.zoom < MIN_SHAPE_PX) return
          this.draft.press = undefined
        }
        const snap = lineTool && !e.shiftKey ? this.snapAt(wx, wy, e.altKey, new Set([item.id])) : null
        this.snapHint = snap
        const end = snap?.point ?? (e.shiftKey ? constrainShapeEnd(item.shape, item.x1, item.y1, wx, wy) : [wx, wy])
        ;[item.x2, item.y2] = lineTool ? end : this.glueCorner(item.x1, item.y1, end[0], end[1], 0, e.shiftKey, e.altKey, this.gridPull())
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
    this.snapHint = null
    this.cornerHint = null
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
    if (this.lineDrag && e.pointerId === this.lineDrag.pointerId) {
      let next = this.draggedLine()
      const which = this.lineDrag.which
      const moved = which === 'start' ? [this.lineDrag.item.x1, this.lineDrag.item.y1] : [this.lineDrag.item.x2, this.lineDrag.item.y2]
      const changed = next && Math.hypot(this.lineDrag.end[0] - moved[0], this.lineDrag.end[1] - moved[1]) > 1e-6
      const snap = this.snapHint
      this.lineDrag = null
      this.snapHint = null
      if (next && changed) {
        // Dropped onto something: stick to it; anywhere else: come loose.
        const attach = snap && samePoint(snap.point, which === 'start' ? [next.x1, next.y1] : [next.x2, next.y2]) ? makeAttach(this.itemById(snap.itemId), snap.point) : null
        next = detach(next, which)
        if (attach) next = which === 'start' ? { ...next, startAttach: attach } : { ...next, endAttach: attach }
        this.scene.updateItems([next])
      }
      this.committedDirty = true
      this.requestRender()
      return
    }
    if (this.iconDrag && e.pointerId === this.iconDrag.pointerId) {
      const icon = this.placingIcon()
      this.iconDrag = null
      if (icon) {
        this.scene.addItem(icon)
        this.tool = 'select'
        this.hooks.onRequestTool('select')
        this.setSelection([icon.id])
        this.updateCursor()
      }
      this.requestRender()
      return
    }
    if (this.flow && e.pointerId === this.flow.pointerId) {
      this.endFlowGesture()
      return
    }
    if (this.cannonGame.pointerUp(e.pointerId)) return
    if (this.balls.release(e.pointerId, e.timeStamp)) return
    if (this.laser.up(e.pointerId, performance.now())) return
    if (this.marbles.pointerUp(e.pointerId)) {
      this.updateCursor()
      return
    }
    if (this.draft && e.pointerId === this.draft.pointerId) {
      const { item } = this.draft
      this.draft = null
      const endSnap = this.snapHint
      this.snapHint = null
      if (item.type === 'shape') {
        const endAttach = endSnap && isLine(item) ? makeAttach(this.itemById(endSnap.itemId), endSnap.point) : null
        if (endAttach && samePoint(endSnap!.point, [item.x2, item.y2])) item.endAttach = endAttach
        const extentPx = Math.hypot(item.x2 - item.x1, item.y2 - item.y1) * this.camera.zoom
        if (extentPx >= MIN_SHAPE_PX) this.scene.addItem(this.withEndNormals(item))
        else this.requestRender() // clear the tiny draft
      } else if (this.tool === 'marble' && this.isClickStroke(item)) {
        // Marble run: a click (not a drag) places a spout instead of a dot.
        const [x, y] = item.points[0]
        this.marbles.add(this.hooks.getMarbleTool?.() ?? 'spout', x, y, performance.now())
        this.requestRender() // clear the draft
      } else {
        this.scene.addItem(this.tool === 'shapepen' ? this.autoCorrect(item) : item)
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

  /** A stroke that barely moved: a click rather than a drawing. */
  private isClickStroke(stroke: StrokeItem): boolean {
    const [x0, y0] = stroke.points[0]
    const reach = stroke.points.reduce((m, [x, y]) => Math.max(m, Math.hypot(x - x0, y - y0)), 0)
    return reach * this.camera.zoom < 5
  }

  /** Shape pen: replace a hand-drawn stroke with the clean shape it looks like (or keep it as drawn). */
  private autoCorrect(stroke: StrokeItem): SceneItem {
    const xs = stroke.points.map((p) => p[0])
    const ys = stroke.points.map((p) => p[1])
    const extentPx = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * this.camera.zoom
    const shape = extentPx >= MIN_RECOGNIZE_PX ? recognizeShape(stroke.points) : null
    if (!shape) return stroke
    const { id, color, size } = stroke
    switch (shape.kind) {
      case 'line':
      case 'arrow': {
        const [[x1, y1], [x2, y2]] = [shape.a, shape.b]
        const item: ShapeItem = { id, type: 'shape', shape: shape.kind, color, size, x1, y1, x2, y2, ...this.sketchyFlag() }
        if (shape.kind === 'arrow' && shape.double) item.startHead = 'arrow'
        return item
      }
      case 'rect':
      case 'ellipse':
        return { id, type: 'shape', shape: shape.kind, color, size, x1: shape.x1, y1: shape.y1, x2: shape.x2, y2: shape.y2, ...this.sketchyFlag() }
      case 'polygon':
        return { ...stroke, points: polygonSamples(shape.points, Math.max(size * 0.6, 2 / this.camera.zoom)) }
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
    if (this.onlyConnectorsSelected() || this.singleSelectedLine()) return null // arrows and lines are reshaped by their ends, not resized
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
    if (this.endpointAt(sx, sy) || this.lineEndAt(sx, sy)) return 'grab'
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
        forceUniform: items.some((i) => i.type === 'text' || i.type === 'image' || i.type === 'icon'),
        motion: this.resizeMotion(items, ...handle.anchor),
      }
      this.glueTargets = this.alignTargets(new Set(items.map((i) => i.id)))
      this.glue = null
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
    const items = this.selectedItems()
    const movers = items.filter((i) => i.type !== 'connector')
    const rect = unionRects(movers.map(itemBounds))
    const targets = rect ? this.alignTargets(new Set(items.map((i) => i.id))) : []
    this.selecting = { kind: 'move', pointerId, start: [wx, wy], items, m: IDENTITY, clickedId, rect, targets, guides: [] }
    this.committedDirty = true // hide originals; they're drawn as a moving overlay
    this.requestRender()
  }

  /**
   * Bounds of the items on screen (plus half a screen of margin) that moving/drawn things can line up with.
   * `outlines`: boxes and shapes count without their line width, so corners meet exactly on the lines.
   */
  private alignTargets(exclude: ReadonlySet<string> = new Set(), outlines = false): Rect[] {
    const v = visibleWorldRect(this.camera, this.width, this.height)
    const near: Rect = {
      minX: v.minX - (v.maxX - v.minX) / 2,
      maxX: v.maxX + (v.maxX - v.minX) / 2,
      minY: v.minY - (v.maxY - v.minY) / 2,
      maxY: v.maxY + (v.maxY - v.minY) / 2,
    }
    return this.scene
      .getItems()
      .filter((i) => !exclude.has(i.id) && i.type !== 'connector')
      .map(outlines ? outlineBounds : itemBounds)
      .filter((b) => rectsIntersect(b, near))
  }

  /** The page grid as a magnet for rectangle corners. */
  private gridPull(): GridPull {
    return { step: gridStep(this.camera.zoom), reach: GRID_SNAP_PX / this.camera.zoom }
  }

  /** Where a new rectangle's first corner goes for a press at (wx, wy). Uses `glueTargets`. */
  private cornerAt(wx: number, wy: number): CornerSnap {
    return snapCorner(wx, wy, this.glueTargets, GUIDE_SNAP_PX / this.camera.zoom, this.gridPull())
  }

  /**
   * Alignment glue while drawing a rect / ellipse / box / icon from corner (ax, ay) to (cx, cy):
   * returns the corner moved so the new thing's edges, center or size match something nearby
   * (`pad` = how far its bounds reach past the corners), or else sits on the `grid` if given.
   * Sets the guides to show. ⌥ = free.
   */
  private glueCorner(ax: number, ay: number, cx: number, cy: number, pad: number, uniform: boolean, free: boolean, grid?: GridPull): [number, number] {
    this.glue = null
    if (free || (!this.glueTargets.length && !grid)) return [cx, cy]
    const dirX = Math.sign(cx - ax) || 1
    const dirY = Math.sign(cy - ay) || 1
    let tx = Math.abs(cx - ax)
    let ty = Math.abs(cy - ay)
    if (uniform) tx = ty = Math.max(tx, ty)
    const motion = { x: axisFromAnchor(ax, dirX, pad), y: axisFromAnchor(ay, dirY, pad) }
    const snap = snapResize(motion, tx, ty, this.glueTargets, GUIDE_SNAP_PX / this.camera.zoom, { uniform, grid })
    if (snap.guides.length || snap.sizes.length) this.glue = snap
    return [ax + dirX * snap.tx, ay + dirY * snap.ty]
  }

  /** How the selection's bounds grow with the resize scale: exact for anything that scales linearly. */
  private resizeMotion(items: SceneItem[], ax: number, ay: number): { x: AxisMotion; y: AxisMotion } | null {
    const movers = items.filter((i) => i.type !== 'connector')
    const b1 = unionRects(movers.map(itemBounds))
    const b2 = unionRects(movers.map((i) => itemBounds(transformItem(i, scaleAbout(ax, ay, 2, 2)))))
    if (!b1 || !b2) return null
    // edge(s) = b1 + (s - 1) * (b2 - b1)
    const lin = (v1: number, v2: number): [number, number] => [2 * v1 - v2, v2 - v1]
    return {
      x: { lo: lin(b1.minX, b2.minX), hi: lin(b1.maxX, b2.maxX) },
      y: { lo: lin(b1.minY, b2.minY), hi: lin(b1.maxY, b2.maxY) },
    }
  }

  private updateSelectGesture(e: PointerEvent): void {
    const g = this.selecting!
    const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
    if (g.kind === 'move') {
      let dx = wx - g.start[0]
      let dy = wy - g.start[1]
      g.guides = []
      // Alignment "glue": near another item's edge or center, jump onto it exactly (⌥ = free).
      if (g.rect && g.targets.length && !e.altKey) {
        const moved = { minX: g.rect.minX + dx, maxX: g.rect.maxX + dx, minY: g.rect.minY + dy, maxY: g.rect.maxY + dy }
        const snap = snapMove(moved, g.targets, GUIDE_SNAP_PX / this.camera.zoom)
        dx += snap.dx
        dy += snap.dy
        g.guides = snap.guides
      }
      g.m = translation(dx, dy)
    } else if (g.kind === 'resize') {
      const [ax, ay] = g.anchor
      const [cx, cy] = g.corner
      let sx = Math.max(MIN_SCALE, (wx - ax) / (cx - ax || 1))
      let sy = Math.max(MIN_SCALE, (wy - ay) / (cy - ay || 1))
      const uniform = g.forceUniform || e.shiftKey
      if (uniform) sx = sy = Math.max(sx, sy)
      this.glue = null
      // Alignment glue: edges, centers and sizes stick to nearby items (⌥ = free).
      if (g.motion && this.glueTargets.length && !e.altKey) {
        const snap = snapResize(g.motion, sx, sy, this.glueTargets, GUIDE_SNAP_PX / this.camera.zoom, { uniform, tMin: MIN_SCALE })
        sx = snap.tx
        sy = snap.ty
        if (snap.guides.length || snap.sizes.length) this.glue = snap
      }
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
              return resized && next.type === 'text' ? { ...next, ...measureText(next.text, next.fontSize, next.bold) } : next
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
    const boxTool = this.tool === 'rect' || this.tool === 'ellipse'
    if ((this.tool !== 'select' && !boxTool) || this.busy) return
    const [wx, wy] = screenToWorld(this.camera, ...this.local(e))
    const hit = this.itemAt(wx, wy)
    const writable = (i: SceneItem | null) => !!i && (i.type === 'text' || i.type === 'node' || i.type === 'connector' || isTextBox(i))
    const target = writable(hit) ? hit : this.textBoxAt(wx, wy)
    if (target) this.editItem(target)
  }

  /** Topmost rectangle/ellipse whose inside contains the point (they may be hollow). */
  private textBoxAt(wx: number, wy: number): ShapeItem | null {
    const items = this.scene.getItems()
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (!isTextBox(it)) continue
      const { x, y, width, height } = shapeBox(it)
      if (width <= 0 || height <= 0) continue
      if (it.shape === 'rect') {
        if (wx >= x && wx <= x + width && wy >= y && wy <= y + height) return it
      } else {
        const dx = (wx - (x + width / 2)) / (width / 2)
        const dy = (wy - (y + height / 2)) / (height / 2)
        if (dx * dx + dy * dy <= 1) return it
      }
    }
    return null
  }

  /** Start editing an item's text: text boxes, box labels, arrow labels and text inside rectangles/ellipses. */
  private editItem(item: SceneItem): void {
    if (item.type === 'text') this.editExisting(item)
    else if (item.type === 'node') {
      this.editing = { kind: 'node', item }
      this.afterEditStart()
    } else if (item.type === 'connector') {
      this.editing = { kind: 'label', item }
      this.afterEditStart()
    } else if (isTextBox(item)) {
      this.editing = { kind: 'shape', item }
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
    // Lines stuck to moving things (and not moving themselves) stretch along.
    const all = new Map(g.items.map((i) => [i.id, i]))
    const stuck = this.scene.getItems().filter((i): i is ShapeItem => !movingIds.has(i.id) && attachedTo(i, movingIds))
    const latest = (id: string) => (all.has(id) ? transformItem(all.get(id)!, g.m) : this.itemById(id))
    return {
      ids: new Set([...conns.map((c) => c.id), ...stuck.map((l) => l.id)]),
      extras: [
        ...conns.map((c) => rerouteConnector(movingIds.has(c.id) ? transformItem(c, g.m) : c, lookup)),
        ...stuck.map((l) => followAttachments(l, latest)),
      ],
    }
  }

  // ---- text ------------------------------------------------------------------

  private editExisting(item: TextItem): void {
    this.editing = { kind: 'text', item, isNew: false }
    this.afterEditStart()
  }

  /** Clicking existing text edits it; clicking empty canvas starts a new text box there. */
  private beginTextEdit(wx: number, wy: number, color: string): void {
    const items = this.scene.getItems()
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]
      if (it.type === 'text' && itemHitTest(it, wx, wy, 4 / this.camera.zoom)) {
        this.editExisting(it)
        return
      }
    }
    const { fontSize, bold } = this.hooks.getTextStyle?.() ?? { fontSize: 24, bold: false }
    const item: TextItem = {
      id: newId(),
      type: 'text',
      color,
      fontSize,
      ...(bold ? { bold: true } : {}),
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
      this.drop.finish()
    }
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()

    if (key === 'escape' && !this.balls.holding) {
      // Esc clears the balls and bombs in flight.
      this.balls.clear()
      this.cannonGame.clearBombs()
      this.laser.clear()
      this.requestRender()
    }
    if (this.tool === 'cannon' && !mod && !this.busy && this.cannonGame.keyDown(key, e.shiftKey)) {
      e.preventDefault()
      return
    }
    if (this.tool === 'paddle' && !mod && !this.busy) {
      if (key === 'escape') {
        this.hooks.onRequestTool('select') // Esc ends the game
        return
      }
      if (!e.repeat || key.startsWith('arrow')) {
        if (this.paddleGame.keyDown(e.code === 'Space' ? 'space' : key)) {
          e.preventDefault()
          return
        }
      } else if (e.code === 'Space') {
        e.preventDefault()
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
      const alignKeys: Record<string, AlignEdge> = { KeyA: 'left', KeyD: 'right', KeyW: 'top', KeyS: 'bottom', KeyC: 'centerX', KeyV: 'centerY' }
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
    this.paddleGame.keyUp(e.key.toLowerCase())
    if (e.code === 'Space') {
      this.spaceDown = false
      this.updateCursor()
    }
  }

  private onBlur = () => {
    this.paddleGame.releaseKeys()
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

  // ---- paint bucket ------------------------------------------------------------

  /**
   * Fill the smallest closed shape around (x, y) with `color`. Clicking a shape already
   * filled with that color removes the fill. One undo step.
   */
  private fillAt(x: number, y: number, color: string): void {
    const target = fillTargetAt(this.scene.getItems(), x, y)
    if (!target) return
    const { fill, ...rest } = target
    this.scene.updateItems([fill === color ? rest : { ...rest, fill: color }])
  }

  // ---- drop everything (gravity) -----------------------------------------------

  /**
   * Let everything on screen (or just the selection) fall straight down and stack, landing on
   * the ground at the bottom of the view. Animated; one undo step.
   */
  /**
   * Clear the whole drawing (one undo step) with a randomly chosen show: the pieces explode,
   * rain down, dissolve, whirl away, blow off or pop. The marble run (spouts, machines) and every
   * ball/marble go too — those aren't saved, so undo doesn't bring them back.
   * Returns 'drawing' if drawn items were removed (undoable), 'toys' if only toys were, null if nothing was there.
   */
  clearScreen(): 'drawing' | 'toys' | null {
    this.finishReveal()
    this.drop.finish()
    if (this.busy) return null
    const hadToys = this.marbles.animating || this.balls.count > 0
    this.marbles.clear()
    this.balls.clear()
    this.requestRender()
    const items = this.scene.getItems()
    if (!items.length) return hadToys ? 'toys' : null
    this.setSelection([])
    this.scene.removeItems(items.map((i) => i.id))
    this.clearFx.start(items)
    return 'drawing'
  }

  dropItems(): void {
    this.finishReveal()
    this.drop.finish()
    if (this.busy) return
    this.drop.start()
  }

  private renderNow(): void {
    const now = performance.now()
    const falling = this.drop.frame(now)
    const ghosts = this.clearFx.frame(now)
    this.cannonGame.step(now)
    this.paddleGame.step(now)
    this.marbles.step(now)
    this.balls.step(now)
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
      if (this.lineDrag) hidden.add(this.lineDrag.item.id)
      if (this.reveal) hidden.add(this.reveal.item.id) // drawn progressively on top instead
      for (const id of this.drop.hiddenIds()) hidden.add(id)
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
    const line = this.singleSelectedLine()
    const dragged = this.draggedLine()
    const handleLine = dragged ?? line
    const endpointHandles =
      single && !this.busy && single.points.length >= 2
        ? [single.points[0], single.points[single.points.length - 1]].map((p) => worldToScreen(this.camera, ...p))
        : handleLine && !this.editing && (!this.busy || dragged)
          ? [worldToScreen(this.camera, handleLine.x1, handleLine.y1), worldToScreen(this.camera, handleLine.x2, handleLine.y2)]
          : null
    const showEraser = this.tool === 'eraser' && this.hover && !this.panning && !this.spaceDown
    const selRect =
      this.selected.size > 0 && !this.editing && !single && !line ? this.selectionScreenRect(transform?.m) : null
    let marquee: Rect | null = null
    if (g?.kind === 'marquee') {
      const [ax, ay] = worldToScreen(this.camera, ...g.start)
      const [bx, by] = worldToScreen(this.camera, ...g.end)
      marquee = rectFromPoints(ax, ay, bx, by)
    }
    // Glue guides only while a draw/resize gesture that makes them is still going.
    const glue =
      this.glue &&
      ((this.draft?.item.type === 'shape' && this.draft.item.shape !== 'line' && this.draft.item.shape !== 'arrow') ||
        this.iconDrag ||
        this.flow?.kind === 'place' ||
        g?.kind === 'resize')
        ? this.glue
        : null
    // Before a rectangle / ellipse is started: a ring where its first corner goes, and what it lines up with.
    const corner = !this.busy && !this.panning && !this.spaceDown ? this.cornerHint : null
    const ring = corner?.point ?? this.snapHint?.point
    this.renderer.composite(this.camera, {
      draft: this.draft?.item ?? null,
      moving: transform ? { items: transform.items.filter((i) => i.type !== 'connector'), m: transform.m } : null,
      extras: [
        ...(preview?.extras ?? []),
        ...this.flowDraft(),
        ...(falling?.followers ?? []),
        ...(dragged ? [dragged] : []),
        ...(this.iconDrag ? [this.placingIcon()!] : []),
      ],
      snap: ring ? worldToScreen(this.camera, ...ring) : null,
      snapKey: corner ? corner.aligned : this.snapHint?.kind === 'key',
      dropping: falling?.dropping ?? null,
      ghosts: [...(ghosts ?? []), ...this.paddleGame.ghostFrames(now)],
      connectionDots,
      highlight,
      endpointHandles,
      selection: selRect ? { rect: selRect, handles: g?.kind !== 'marquee' && !this.onlyConnectorsSelected() } : null,
      marquee,
      guides: g?.kind === 'move' ? this.guideSegments(g.guides) : glue ? this.guideSegments(glue.guides) : corner ? this.guideSegments(corner.guides) : null,
      sizeMarks: glue ? this.sizeMarkSegments(glue.sizes) : null,
      eraser: showEraser && !this.capture ? { x: this.hover![0], y: this.hover![1], r: ERASER_RADIUS_PX } : null,
      capture: this.capture ? { rect: this.captureScreenRect() } : null,
      reveal: revealProgress !== null ? { item: this.reveal!.item, progress: revealProgress } : null,
      balls: this.balls.balls,
      cannonGame: this.cannonGame.overlay(now),
      paddleGame: this.paddleGame.overlay(now),
      ripples: this.balls.ripples(now).map((r) => ({ ...r, progress: (now - r.t) / 450 })),
      spouts: this.marbles.overlay(now),
      marbleParts: this.marbles.partsArt(),
      laser: this.tool === 'laser' || this.laser.animating ? this.laser.overlay(now, this.tool === 'laser' && !this.panning && !this.spaceDown ? this.hover : null) : null,
    })
    // Keep animating while anything moves.
    if (revealProgress !== null || this.drop.active || this.clearFx.active || this.balls.animating || this.cannonGame.animating || this.paddleGame.animating || this.marbles.animating || this.laser.animating) this.requestRender()
  }

  /** Alignment guides as screen-space segments, a little longer than the items they connect. */
  private guideSegments(guides: readonly GuideLine[]): [number, number, number, number][] {
    const pad = 12 / this.camera.zoom
    return guides.map((gl) =>
      gl.axis === 'x'
        ? [...worldToScreen(this.camera, gl.pos, gl.from - pad), ...worldToScreen(this.camera, gl.pos, gl.to + pad)]
        : [...worldToScreen(this.camera, gl.from - pad, gl.pos), ...worldToScreen(this.camera, gl.to + pad, gl.pos)],
    ) as [number, number, number, number][]
  }

  /** Matching sizes as screen-space dimension lines: widths just above the rect, heights just left of it. */
  private sizeMarkSegments(marks: readonly SizeMark[]): [number, number, number, number][] {
    const gap = 8
    return marks.map(({ axis, rect }) => {
      const [x1, y1] = worldToScreen(this.camera, rect.minX, rect.minY)
      const [x2, y2] = worldToScreen(this.camera, rect.maxX, rect.maxY)
      return axis === 'x' ? [x1, y1 - gap, x2, y1 - gap] : [x1 - gap, y1, x1 - gap, y2]
    })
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
      selectionHasNodes: this.selectedItems().some((i) => i.type === 'node' && i.shape !== 'sticky'),
      selectionImage: this.selectionImageState(),
      cropping: this.cropping,
      selectionRoute: this.selectionRoute(),
      selectionFillable: this.selectedItems().some((i) => this.canFillItem(i)),
      selectionHeads: this.selectionHeads(),
      selectionText: this.selectionText(),
    })
  }

  private selectionRoute(): { value: LineRoute | null } | null {
    let value: LineRoute | null | undefined
    for (const item of this.selectedItems()) {
      let r: LineRoute | null = null
      if (item.type === 'connector') r = item.routing
      else if (item.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow')) r = shapeRoute(item)
      if (!r) continue
      value = value === undefined ? r : value === r ? value : null
    }
    return value === undefined ? null : { value }
  }

  private selectionText(): { fontSize: number | null; bold: boolean | null; list: ListKind | null } | null {
    const texts = this.selectedItems().filter((i): i is TextItem => i.type === 'text')
    if (!texts.length) return null
    const size = Math.round(texts[0].fontSize)
    const bold = !!texts[0].bold
    return {
      fontSize: texts.every((t) => Math.round(t.fontSize) === size) ? size : null,
      bold: texts.every((t) => !!t.bold === bold) ? bold : null,
      list: texts.every((t) => textListKind(t.text) === textListKind(texts[0].text)) ? textListKind(texts[0].text) : null,
    }
  }

  private selectionHeads(): { start: LineHead | null; end: LineHead | null } | null {
    let start: LineHead | null | undefined
    let end: LineHead | null | undefined
    for (const item of this.selectedItems()) {
      let h: { start: LineHead; end: LineHead } | null = null
      if (item.type === 'shape') h = item.shape === 'line' || item.shape === 'arrow' ? shapeHeads(item) : null
      else if (item.type === 'connector') h = { start: item.startHead ?? 'none', end: item.endHead ?? 'triangle' }
      if (!h) continue
      start = start === undefined ? h.start : start === h.start ? start : null
      end = end === undefined ? h.end : end === h.end ? end : null
    }
    return start === undefined ? null : { start: start ?? null, end: end ?? null }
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
      this.hooks.onTextEdit({ id: item.id, text: item.text, color: item.color, fontSize: item.fontSize, bold: item.bold, screenX, screenY, zoom, align: 'left' })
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
    } else if (ed.kind === 'shape') {
      const cur = this.itemById(ed.item.id)
      const item = cur && isTextBox(cur) ? cur : ed.item
      const box = shapeBox(item)
      const [screenX, screenY] = worldToScreen(this.camera, box.x + box.width / 2, box.y + box.height / 2)
      this.hooks.onTextEdit({
        id: item.id,
        text: item.text ?? '',
        color: item.color,
        fontSize: nodeFontSize(item.size),
        screenX,
        screenY,
        zoom,
        align: 'center',
        wrapWidth: shapeTextWidth(item),
      })
    } else {
      const conn = ed.item
      const [screenX, screenY] = worldToScreen(this.camera, ...connectorLabelPoint(conn))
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
    this.canvas.style.cursor = this.cursor()
    this.requestRender()
  }

  private cursor(): string {
    if (this.panning) return 'grabbing'
    if (this.spaceDown) return 'grab'
    if (this.capture) return 'crosshair'
    switch (this.tool) {
      case 'eraser':
        return 'none' // the renderer draws the eraser outline instead
      case 'text':
        return 'text'
      case 'fill':
        return BUCKET_CURSOR
      case 'select':
        return 'default'
      case 'cannon':
        return this.cannonGame.wantsPointer ? 'pointer' : 'crosshair'
      case 'paddle':
        return 'ew-resize'
      case 'laser':
        return 'none' // the renderer draws the red dot instead
      case 'marble':
        return this.marbles.wantsResize ? 'ns-resize' : this.marbles.wantsPointer ? 'grab' : 'crosshair'
      default:
        return 'crosshair'
    }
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

/** Did a text edit change only the size / weight (so it still needs saving)? */
function sameTextStyle(a: TextItem, b: SceneItem | undefined): boolean {
  return b?.type === 'text' && b.fontSize === a.fontSize && !!b.bold === !!a.bold
}
