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
}

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse'

/** Geometric shape defined by a drag from (x1, y1) to (x2, y2). Outline only. */
export interface ShapeItem extends ItemBase {
  type: 'shape'
  shape: ShapeKind
  /** Line width in world units. */
  size: number
  x1: number
  y1: number
  x2: number
  y2: number
}

/** Multi-line text anchored at its top-left corner. Width/height are measured on commit. */
export interface TextItem extends ItemBase {
  type: 'text'
  x: number
  y: number
  text: string
  fontSize: number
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
}

export type SceneItem = StrokeItem | ShapeItem | TextItem | CurveItem | ImageItem

export type Tool = 'select' | 'pen' | ShapeKind | 'text' | 'eraser'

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
