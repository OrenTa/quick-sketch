/** A sampled input point in world coordinates. `t` is ms since the stroke started. */
export type Point = [x: number, y: number, t: number]

interface ItemBase {
  id: string
  color: string
}

/** Freehand pen stroke. */
export interface StrokeItem extends ItemBase {
  type: 'stroke'
  /** Base stroke width in world units. */
  size: number
  points: Point[]
  /** Fill color inside the closed outline (paint bucket); absent = not filled. */
  fill?: string
  /** Highlighter mark: even width, flat ends, see-through (`size` is the full marker width). */
  highlight?: boolean
}

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse'

/** How a line, arrow or flowchart arrow runs between its ends. */
export type LineRoute = 'straight' | 'curve' | 'elbow'

/** What decorates one end of a line, arrow or connector. */
export type LineHead = 'none' | 'arrow' | 'triangle' | 'bar' | 'dot'

/** Geometric shape defined by a drag from (x1, y1) to (x2, y2). Outline, optionally filled. */
/** Where a line end sits on another item: its id and the spot as a fraction (0..1) of that item's box. */
export interface LineAttach {
  itemId: string
  u: number
  v: number
}

export interface ShapeItem extends ItemBase {
  type: 'shape'
  shape: ShapeKind
  /** Line width in world units. */
  size: number
  x1: number
  y1: number
  x2: number
  y2: number
  /** Fill color inside the closed outline (paint bucket); absent = not filled. */
  fill?: string
  /** Text written inside a rect/ellipse (double-click it), centered and wrapped. Absent = none. */
  text?: string
  /** Line/arrow ends. Absent = the classic look: nothing at the start, an open arrowhead at the end of an 'arrow'. */
  startHead?: LineHead
  endHead?: LineHead
  /** Line/arrow path between the ends. Absent = straight. */
  route?: 'curve' | 'elbow'
  /**
   * Unit normal of the surface each end touches (box edge, circle, other line), pointing out of
   * the surface toward the line. Curved / broken lines leave and arrive perpendicular to it.
   * Absent = the end touches nothing.
   */
  startNormal?: [number, number]
  endNormal?: [number, number]
  /**
   * The item each end of a line/arrow is stuck to (it snapped onto it), and where on it, as a
   * fraction of that item's box: the end follows when the item moves or resizes. Absent = free end.
   */
  startAttach?: LineAttach
  endAttach?: LineAttach
  /** Hand-drawn look (wobbly, double-stroked outline). Absent = clean lines. */
  sketchy?: boolean
}

/** Multi-line text anchored at its top-left corner. Width/height are measured on commit. */
export interface TextItem extends ItemBase {
  type: 'text'
  x: number
  y: number
  text: string
  fontSize: number
  /** Bold text. Absent = normal weight. */
  bold?: boolean
  width: number
  height: number
}

export type CurveFamily = 'rose' | 'spiro' | 'lissajous' | 'butterfly' | 'harmonograph' | 'heart' | 'maurer'

/**
 * A generated math curve. Stores the recipe (family + params), not points, so it stays
 * small and editable. The normalized drawing ([-1, 1] on its longer side) is placed at
 * center (cx, cy) and stretched by half-extents (rx, ry).
 */
export interface CurveItem extends ItemBase {
  type: 'curve'
  family: CurveFamily
  params: Record<string, number>
  rainbow: boolean
  /** Brush size; the rendered line is half of this (see curveLineWidth). */
  size: number
  cx: number
  cy: number
  rx: number
  ry: number
  /** Fill color inside the closed outline (paint bucket); absent = not filled. */
  fill?: string
}

/**
 * A pasted / dropped picture. The pixels live in separate image storage (see storage/db.ts
 * "assets"); the item only references them, so autosave and undo stay small and fast.
 * `color` is unused for images.
 */
export interface ImageItem extends ItemBase {
  type: 'image'
  assetId: string
  x: number
  y: number
  width: number
  height: number
  /** Only part of the picture is shown: a rectangle as fractions (0..1) of the full picture. Absent = all of it. */
  crop?: { x: number; y: number; w: number; h: number }
  /** See-through amount, 0.05..1. Absent = fully opaque. */
  opacity?: number
}

/** Flowchart box shapes; 'sticky' is a sticky note (colored paper, no border, soft shadow). */
export type NodeShape = 'process' | 'decision' | 'terminal' | 'sticky'
export type Side = 'top' | 'right' | 'bottom' | 'left'

/** A flowchart box with centered, wrapped text. */
export interface NodeItem extends ItemBase {
  type: 'node'
  shape: NodeShape
  x: number
  y: number
  width: number
  height: number
  text: string
  /** Brush size: border width and text size derive from it. */
  size: number
  /** Fill color inside the closed outline (paint bucket); absent = not filled. */
  fill?: string
  /** Hand-drawn look (wobbly, double-stroked outline). Absent = clean lines. */
  sketchy?: boolean
}

/** A connector end: attached to a box side, or a free point. */
export type ConnectorEnd = { nodeId: string; side: Side } | { x: number; y: number }

/**
 * A flowchart arrow. Ends reference boxes; `points` is the cached route, recomputed by the
 * engine whenever an attached box changes (in the same undo step).
 */
export interface ConnectorItem extends ItemBase {
  type: 'connector'
  from: ConnectorEnd
  to: ConnectorEnd
  routing: LineRoute
  points: [number, number][]
  label: string
  /** Measured label size in world units (0 when there is no label). */
  labelWidth: number
  labelHeight: number
  size: number
  /** Dashed line. Absent = solid. */
  dashed?: boolean
  /**
   * `points` were worked out by a diagram layout (they go around other boxes), with the label at
   * this fraction (0..1) of the way. Kept while both ends move together; once the ends move apart
   * the arrow goes back to the automatic route and this is dropped (see rerouteConnector).
   */
  laidOut?: { labelAt: number }
  /** Absent = nothing at the start, a filled triangle at the end. */
  startHead?: LineHead
  endHead?: LineHead
  /** Hand-drawn look (wobbly, double-stroked line). Absent = clean lines. */
  sketchy?: boolean
}

/** Items that can be drawn with the hand-drawn look. */
export type SketchyItem = ShapeItem | NodeItem | ConnectorItem

export function canBeSketchy(item: SceneItem): item is SketchyItem {
  return item.type === 'shape' || item.type === 'node' || item.type === 'connector'
}

export type IconKind =
  | 'user'
  | 'users'
  | 'enterprise'
  | 'server'
  | 'database'
  | 'cloud'
  | 'backend'
  | 'browser'
  | 'mobile'
  | 'laptop'
  | 'gear'
  | 'lock'
  | 'globe'
  | 'mail'
  | 'file'
  | 'api'
  | 'shield'
  | 'key'
  | 'queue'
  | 'cart'

/** A simple line icon (user, server, …) drawn in `color` inside its box. `fill` tints the inside of the picture's solid parts. */
export interface IconItem extends ItemBase {
  type: 'icon'
  icon: IconKind
  x: number
  y: number
  width: number
  height: number
  /** Line width on the 24-unit icon grid scaled to the box: brush size S/M/L → thin/normal/bold. */
  size: number
  fill?: string
}

export type SceneItem =
  | StrokeItem
  | ShapeItem
  | TextItem
  | CurveItem
  | ImageItem
  | NodeItem
  | ConnectorItem
  | IconItem

/** Items that can carry a `fill` color (whether this one is actually closed is up to fill.ts). */
export type FillableItem = StrokeItem | ShapeItem | CurveItem | NodeItem | IconItem

export type Tool = 'select' | 'pen' | 'shapepen' | 'highlighter' | ShapeKind | 'text' | 'node' | 'sticky' | 'icon' | 'ball' | 'marble' | 'cannon' | 'paddle' | 'laser' | 'eraser' | 'fill'

export const SHAPE_KINDS: readonly ShapeKind[] = ['line', 'arrow', 'rect', 'ellipse']

export function isShapeTool(tool: Tool): tool is ShapeKind {
  return (SHAPE_KINDS as readonly string[]).includes(tool)
}

/** Maps world → screen: screen = world * zoom + (x, y). Screen units are CSS pixels. */
export interface Camera {
  x: number
  y: number
  zoom: number
}

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}
