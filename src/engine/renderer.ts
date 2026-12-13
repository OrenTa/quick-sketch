import { visibleWorldRect } from './camera'
import { buildItemGeometry, drawCurveProgress, drawItem, type Geometry } from './draw'
import { itemBounds, rectsIntersect } from './geometry'
import { PAPER } from './colors'
import type { Ghost } from './toys/clearAnimation'
import type { Ball } from './toys/physics'
import { drawBall, drawCannonOverlay, type CannonOverlay } from './toys/toyArt'
import { drawPaddleOverlay, type PaddleOverlay } from './toys/paddleArt'
import { drawLaser, type LaserOverlay } from './toys/laser'
import { drawSpouts, type SpoutArt } from './toys/marbles'
import { drawParts, type MarblePart } from './toys/marbleParts'
import type { Affine } from './transform'
import type { Camera, CurveItem, Rect, SceneItem } from './types'

const GRID_DOT = '#d6d5d0'
const GRID_STEP = 24 // world units
const MIN_GRID_SCREEN_STEP = 12 // CSS px; coarsen the grid when zoomed out

interface CachedItem {
  path: Geometry
  bounds: Rect
}

const SELECTION_COLOR = '#1971c2'
const GUIDE_COLOR = '#e0388f'
export const HANDLE_SIZE = 8 // CSS px

export interface OverlayOptions {
  /** In-progress pen stroke or shape. */
  draft?: SceneItem | null
  /** Items being moved/resized, drawn with an extra world-space transform (originals are hidden). */
  moving?: { items: readonly SceneItem[]; m: Affine } | null
  /** Selection outline in screen CSS px; handles at its corners when `handles` is set. */
  selection?: { rect: Rect; handles: boolean } | null
  /** Marquee (drag-to-select) rectangle in screen CSS px. */
  marquee?: Rect | null
  /** Alignment guides while moving, as screen CSS px segments [x1, y1, x2, y2]. */
  guides?: readonly [number, number, number, number][] | null
  /** Matching widths/heights while drawing or resizing: screen CSS px dimension lines [x1, y1, x2, y2] (drawn with end ticks). */
  sizeMarks?: readonly [number, number, number, number][] | null
  /** Eraser outline in screen CSS px. */
  eraser?: { x: number; y: number; r: number } | null
  /** Items falling during "drop everything", drawn shifted down by `dy` (world units). */
  dropping?: readonly { item: SceneItem; dy: number }[] | null
  /** Pieces of a just-cleared drawing flying away ("clear screen"). */
  ghosts?: readonly Ghost[] | null
  /** Bouncing balls (the physics toy), in world coordinates. */
  balls?: readonly Ball[]
  /** Cannon game: cannon, planes, bombs, explosions (screen CSS px). */
  cannonGame?: CannonOverlay | null
  /** Paddle game: paddle, ball, pops, score (screen CSS px). */
  paddleGame?: PaddleOverlay | null
  /** Rings where a ball played a musical line (world units); `progress` 0 → 1 as it fades. */
  ripples?: readonly { x: number; y: number; r: number; color: string; progress: number }[]
  /** Marble-run spouts (screen CSS px). */
  spouts?: readonly SpoutArt[] | null
  /** Marble-run machines (world coordinates). */
  marbleParts?: { parts: readonly MarblePart[]; hoverId: number | null } | null
  /** Laser pointer trails and dot (screen CSS px). */
  laser?: LaserOverlay | null
  /** Extra items drawn as-is on top (flowchart drafts, connectors re-routed during a move). */
  extras?: readonly SceneItem[]
  /** Connection dots on a hovered box (screen px); `active` is the one under the pointer (-1 = none). */
  connectionDots?: { points: [number, number][]; active: number } | null
  /** Box a new connector would attach to (screen px). */
  highlight?: Rect | null
  /** Where a line end would snap (screen px); `snapKey` = a special point (corner / side middle / line end). */
  snap?: [number, number] | null
  snapKey?: boolean
  /** Draggable ends of a selected connector (screen px). */
  endpointHandles?: [number, number][] | null
  /** A curve "drawing itself": shown up to `progress` (0–1) with a glowing pen tip. */
  reveal?: { item: CurveItem; progress: number } | null
  /** Copy-area mode: dims everything except `rect` (screen CSS px; null = nothing chosen yet). */
  capture?: { rect: Rect | null } | null
}

export interface CommittedOptions {
  /** Drawn translucent (pending erase). */
  faded?: ReadonlySet<string>
  /** Not drawn at all (e.g. text currently being edited in the overlay). */
  hidden?: ReadonlySet<string>
  /** Drawn without its text/label (a box or arrow whose text is being edited). */
  hideTextOf?: string | null
}

/**
 * Two-layer renderer:
 *  - an offscreen "committed" layer with background, grid and all finished items,
 *    re-rendered only when the scene or camera changes;
 *  - the visible canvas, which blits that layer and draws the in-progress item on top.
 * This keeps per-frame cost while drawing independent of how many items exist.
 */
export class Renderer {
  private ctx: CanvasRenderingContext2D
  private layer = document.createElement('canvas')
  private layerCtx: CanvasRenderingContext2D
  // Items are immutable, so the object itself is a safe cache key; WeakMap self-prunes.
  private cache = new WeakMap<SceneItem, CachedItem>()
  private width = 0
  private height = 0
  private dpr = 1
  showGrid = true

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true })
    const layerCtx = this.layer.getContext('2d', { alpha: false })
    if (!ctx || !layerCtx) throw new Error('Canvas 2D not supported')
    this.ctx = ctx
    this.layerCtx = layerCtx
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width
    this.height = height
    this.dpr = dpr
    for (const c of [this.canvas, this.layer]) {
      c.width = Math.max(1, Math.round(width * dpr))
      c.height = Math.max(1, Math.round(height * dpr))
    }
  }

  renderCommitted(items: readonly SceneItem[], cam: Camera, opts: CommittedOptions = {}): void {
    const ctx = this.layerCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, this.layer.width, this.layer.height)

    if (this.showGrid) this.drawGrid(ctx, cam)

    this.applyCamera(ctx, cam)
    const view = visibleWorldRect(cam, this.width, this.height)
    for (const item of items) {
      if (opts.hidden?.has(item.id)) continue
      const entry = this.entry(item)
      if (!rectsIntersect(entry.bounds, view)) continue
      ctx.globalAlpha = opts.faded?.has(item.id) ? 0.2 : 1
      drawItem(ctx, item, entry.path, opts.hideTextOf === item.id)
    }
    ctx.globalAlpha = 1
  }

  composite(cam: Camera, o: OverlayOptions = {}): void {
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(this.layer, 0, 0)
    if (o.moving) {
      // Preview via a canvas transform of the cached geometry: cheap at any selection size.
      // (During resize this also scales line widths; the committed result keeps them.)
      this.applyCamera(ctx, cam)
      const { sx, sy, tx, ty } = o.moving.m
      ctx.transform(sx, 0, 0, sy, tx, ty)
      for (const item of o.moving.items) drawItem(ctx, item, this.entry(item).path)
    }
    if (o.dropping?.length) {
      for (const { item, dy } of o.dropping) {
        this.applyCamera(ctx, cam)
        ctx.translate(0, dy)
        drawItem(ctx, item, this.entry(item).path)
      }
    }
    if (o.ghosts?.length) {
      for (const g of o.ghosts) {
        this.applyCamera(ctx, cam)
        ctx.globalAlpha = Math.min(1, g.alpha)
        ctx.translate(g.cx + g.dx, g.cy + g.dy)
        ctx.rotate(g.rot)
        ctx.scale(g.scale, g.scale)
        ctx.translate(-g.cx, -g.cy)
        drawItem(ctx, g.item, this.entry(g.item).path)
      }
      ctx.globalAlpha = 1
    }
    if (o.draft) {
      this.applyCamera(ctx, cam)
      drawItem(ctx, o.draft, buildItemGeometry(o.draft, false))
    }
    if (o.extras?.length) {
      this.applyCamera(ctx, cam)
      for (const item of o.extras) drawItem(ctx, item, buildItemGeometry(item))
    }
    if (o.ripples?.length) {
      this.applyCamera(ctx, cam)
      for (const r of o.ripples) {
        ctx.beginPath()
        ctx.arc(r.x, r.y, r.r * (0.35 + 0.65 * r.progress), 0, Math.PI * 2)
        ctx.strokeStyle = r.color
        ctx.globalAlpha = 0.6 * (1 - r.progress)
        ctx.lineWidth = 2.5 / cam.zoom
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
    if (o.marbleParts) {
      this.applyCamera(ctx, cam)
      drawParts(ctx, o.marbleParts.parts, cam.zoom, o.marbleParts.hoverId)
    }
    if (o.balls?.length) {
      this.applyCamera(ctx, cam)
      for (const b of o.balls) drawBall(ctx, b)
    }
    if (o.reveal) {
      this.applyCamera(ctx, cam)
      const { tip, color } = drawCurveProgress(ctx, o.reveal.item, o.reveal.progress)
      if (tip) this.drawPenTip(ctx, cam, tip, color)
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (o.selection) this.drawSelection(ctx, o.selection.rect, o.selection.handles)
    if (o.highlight) {
      const r = o.highlight
      ctx.strokeStyle = SELECTION_COLOR
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(r.minX - 4, r.minY - 4, r.maxX - r.minX + 8, r.maxY - r.minY + 8, 8)
      ctx.stroke()
    }
    if (o.connectionDots) {
      o.connectionDots.points.forEach(([x, y], i) => {
        const active = i === o.connectionDots!.active
        ctx.beginPath()
        ctx.arc(x, y, active ? 7 : 5, 0, Math.PI * 2)
        ctx.fillStyle = active ? SELECTION_COLOR : '#ffffff'
        ctx.fill()
        ctx.lineWidth = 1.5
        ctx.strokeStyle = SELECTION_COLOR
        ctx.stroke()
      })
    }
    if (o.endpointHandles) {
      for (const [x, y] of o.endpointHandles) {
        ctx.beginPath()
        ctx.arc(x, y, 6, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = SELECTION_COLOR
        ctx.stroke()
      }
    }
    if (o.snap) {
      const [x, y] = o.snap
      ctx.beginPath()
      ctx.arc(x, y, o.snapKey ? 8 : 6, 0, Math.PI * 2)
      ctx.fillStyle = o.snapKey ? 'rgba(25, 113, 194, 0.18)' : 'rgba(25, 113, 194, 0.10)'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = SELECTION_COLOR
      ctx.stroke()
      if (o.snapKey) {
        ctx.beginPath()
        ctx.arc(x, y, 2.5, 0, Math.PI * 2)
        ctx.fillStyle = SELECTION_COLOR
        ctx.fill()
      }
    }
    if (o.guides?.length) {
      ctx.strokeStyle = GUIDE_COLOR
      ctx.lineWidth = 1
      ctx.beginPath()
      for (const [x1, y1, x2, y2] of o.guides) {
        // Half-pixel offset keeps the 1px line crisp.
        ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5)
        ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5)
      }
      ctx.stroke()
    }
    if (o.sizeMarks?.length) {
      ctx.strokeStyle = GUIDE_COLOR
      ctx.lineWidth = 1
      ctx.beginPath()
      const tick = 4
      for (const [x1, y1, x2, y2] of o.sizeMarks) {
        const horizontal = Math.abs(y2 - y1) < Math.abs(x2 - x1)
        const [ax, ay, bx, by] = [Math.round(x1) + 0.5, Math.round(y1) + 0.5, Math.round(x2) + 0.5, Math.round(y2) + 0.5]
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        for (const [px, py] of [[ax, ay], [bx, by]]) {
          if (horizontal) {
            ctx.moveTo(px, py - tick)
            ctx.lineTo(px, py + tick)
          } else {
            ctx.moveTo(px - tick, py)
            ctx.lineTo(px + tick, py)
          }
        }
      }
      ctx.stroke()
    }
    if (o.cannonGame) drawCannonOverlay(ctx, o.cannonGame)
    if (o.paddleGame) drawPaddleOverlay(ctx, o.paddleGame)
    if (o.spouts?.length) drawSpouts(ctx, o.spouts)
    if (o.laser) drawLaser(ctx, o.laser)
    if (o.marquee) {
      const r = o.marquee
      ctx.fillStyle = 'rgba(25, 113, 194, 0.08)'
      ctx.fillRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY)
      ctx.strokeStyle = SELECTION_COLOR
      ctx.lineWidth = 1
      ctx.strokeRect(r.minX + 0.5, r.minY + 0.5, r.maxX - r.minX, r.maxY - r.minY)
    }
    if (o.capture) {
      const r = o.capture.rect
      const dim = new Path2D()
      dim.rect(0, 0, this.width, this.height)
      if (r) dim.rect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'
      ctx.fill(dim, 'evenodd')
      if (r) {
        ctx.strokeStyle = SELECTION_COLOR
        ctx.lineWidth = 1.5
        ctx.setLineDash([6, 4])
        ctx.strokeRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY)
        ctx.setLineDash([])
      }
    }
    const cursor = o.eraser
    if (cursor) {
      ctx.beginPath()
      ctx.arc(cursor.x, cursor.y, cursor.r, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)'
      ctx.stroke()
    }
  }

  private drawPenTip(ctx: CanvasRenderingContext2D, cam: Camera, [wx, wy]: [number, number], color: string): void {
    const x = wx * cam.zoom + cam.x
    const y = wy * cam.zoom + cam.y
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 14)
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
    glow.addColorStop(0.3, color)
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.globalAlpha = 0.85
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(x, y, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  private drawSelection(ctx: CanvasRenderingContext2D, r: Rect, handles: boolean): void {
    ctx.strokeStyle = SELECTION_COLOR
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    ctx.strokeRect(r.minX, r.minY, r.maxX - r.minX, r.maxY - r.minY)
    ctx.setLineDash([])
    if (!handles) return
    const h = HANDLE_SIZE
    for (const [x, y] of [
      [r.minX, r.minY],
      [r.maxX, r.minY],
      [r.minX, r.maxY],
      [r.maxX, r.maxY],
    ]) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x - h / 2, y - h / 2, h, h)
      ctx.strokeRect(x - h / 2, y - h / 2, h, h)
    }
  }

  private applyCamera(ctx: CanvasRenderingContext2D, cam: Camera): void {
    const d = this.dpr
    ctx.setTransform(d * cam.zoom, 0, 0, d * cam.zoom, d * cam.x, d * cam.y)
  }

  private drawGrid(ctx: CanvasRenderingContext2D, cam: Camera): void {
    let step = GRID_STEP
    while (step * cam.zoom < MIN_GRID_SCREEN_STEP) step *= 2
    const s = step * cam.zoom
    const startX = ((cam.x % s) + s) % s
    const startY = ((cam.y % s) + s) % s
    const r = 1
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.fillStyle = GRID_DOT
    for (let x = startX; x < this.width; x += s) {
      for (let y = startY; y < this.height; y += s) {
        ctx.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }
  }

  private entry(item: SceneItem): CachedItem {
    let e = this.cache.get(item)
    if (!e) {
      e = { path: buildItemGeometry(item), bounds: itemBounds(item) }
      this.cache.set(item, e)
    }
    return e
  }
}
