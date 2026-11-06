import { visibleWorldRect } from './camera'
import { buildItemGeometry, drawCurveProgress, drawItem, type Geometry } from './draw'
import { itemBounds, rectsIntersect } from './geometry'
import type { Ball } from './physics'
import { CANNON_SCALE, PLANE_SCALE, elevationDegrees } from './cannon'
import type { Affine } from './transform'
import type { Camera, CurveItem, Rect, SceneItem } from './types'

const BACKGROUND = '#fbfbfa'
/** Line color for the toy drawings (cannon, planes). */
const SKETCH_INK = '#1e1e1e'
const GRID_DOT = '#d6d5d0'
const GRID_STEP = 24 // world units
const MIN_GRID_SCREEN_STEP = 12 // CSS px; coarsen the grid when zoomed out

interface CachedItem {
  path: Geometry
  bounds: Rect
}

const SELECTION_COLOR = '#1971c2'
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
  /** Eraser outline in screen CSS px. */
  eraser?: { x: number; y: number; r: number } | null
  /** Items falling during "drop everything", drawn shifted down by `dy` (world units). */
  dropping?: readonly { item: SceneItem; dy: number }[] | null
  /** Bouncing balls (the physics toy), in world coordinates. */
  balls?: readonly Ball[]
  /** Cannon toy, in screen CSS px; `path` is the dotted flight guide. */
  cannon?: { x: number; y: number; angle: number; power: number; aiming: boolean; path: [number, number][]; score: number } | null
  /** Planes to shoot down (screen CSS px). */
  planes?: readonly { x: number; y: number; angle: number; t: number; down: boolean; trail: [number, number][] }[]
  /** Bombs in flight (screen CSS px). */
  bombs?: readonly { x: number; y: number; r: number }[]
  /** Explosions (screen CSS px); `t` goes 0 → 1 over the blast's life. */
  blasts?: readonly { x: number; y: number; t: number; seed: number }[]
  /** Extra items drawn as-is on top (flowchart drafts, connectors re-routed during a move). */
  extras?: readonly SceneItem[]
  /** Connection dots on a hovered box (screen px); `active` is the one under the pointer (-1 = none). */
  connectionDots?: { points: [number, number][]; active: number } | null
  /** Box a new connector would attach to (screen px). */
  highlight?: Rect | null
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
    ctx.fillStyle = BACKGROUND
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
    if (o.draft) {
      this.applyCamera(ctx, cam)
      drawItem(ctx, o.draft, buildItemGeometry(o.draft, false))
    }
    if (o.extras?.length) {
      this.applyCamera(ctx, cam)
      for (const item of o.extras) drawItem(ctx, item, buildItemGeometry(item))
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
    if (o.planes) for (const p of o.planes) drawPlane(ctx, p)
    if (o.cannon) drawCannon(ctx, o.cannon)
    if (o.bombs) for (const b of o.bombs) drawBomb(ctx, b.x, b.y, b.r)
    if (o.blasts) for (const b of o.blasts) drawBlast(ctx, b.x, b.y, b.t, b.seed)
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

/** A shiny rubber ball with a stripe that spins as it rolls. */
function drawBall(ctx: CanvasRenderingContext2D, b: Ball): void {
  const { x, y, r } = b
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = b.color
  ctx.fill()
  ctx.clip()
  ctx.translate(x, y)
  ctx.rotate(b.angle)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
  ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.36)
  ctx.restore()
  // Light from the top-left, shadow toward the edge.
  const shade = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r)
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.8)')
  shade.addColorStop(0.25, 'rgba(255, 255, 255, 0.15)')
  shade.addColorStop(0.7, 'rgba(0, 0, 0, 0)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.35)')
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = shade
  ctx.fill()
}

// ---- cannon toy (all in screen CSS px) ------------------------------------------

function drawCannon(
  ctx: CanvasRenderingContext2D,
  c: { x: number; y: number; angle: number; power: number; aiming: boolean; path: [number, number][]; score: number },
): void {
  // Dotted flight guide, fading out along the way.
  const n = c.path.length
  c.path.forEach(([x, y], i) => {
    if (i === 0) return
    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(224, 49, 49, ${c.aiming ? 0.75 * (1 - i / (n + 4)) : 0.55})`
    ctx.fill()
  })

  // A simple line drawing, like the rest of the sketch.
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.scale(CANNON_SCALE, CANNON_SCALE)
  ctx.strokeStyle = SKETCH_INK
  ctx.lineWidth = 2 / CANNON_SCALE
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Barrel: a tapered tube with a rounded back and a rim at the muzzle.
  ctx.save()
  ctx.rotate(c.angle)
  ctx.beginPath()
  ctx.moveTo(-6, -7)
  ctx.lineTo(28, -5)
  ctx.lineTo(28, 5)
  ctx.lineTo(-6, 7)
  ctx.arc(-6, 0, 7, Math.PI / 2, -Math.PI / 2)
  ctx.closePath()
  ctx.fillStyle = BACKGROUND
  ctx.fill() // paper-colored inside so the wheel line doesn't show through
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(28, -7)
  ctx.lineTo(28, 7)
  ctx.moveTo(32, -7)
  ctx.lineTo(32, 7)
  ctx.moveTo(28, -7)
  ctx.lineTo(32, -7)
  ctx.moveTo(28, 7)
  ctx.lineTo(32, 7)
  ctx.stroke()
  ctx.restore()
  // Wheel with spokes.
  ctx.beginPath()
  ctx.arc(0, 4, 9, 0, Math.PI * 2)
  ctx.fillStyle = BACKGROUND
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6
    ctx.moveTo(Math.cos(a) * 9, 4 + Math.sin(a) * 9)
    ctx.lineTo(-Math.cos(a) * 9, 4 - Math.sin(a) * 9)
  }
  ctx.stroke()
  ctx.restore()

  // Angle, power and planes shot down, under the cannon.
  const score = c.score ? `  ·  ✈ ${c.score}` : ''
  const label = `${elevationDegrees(c.angle)}°  ·  ${Math.round(c.power * 100)}%${score}`
  ctx.font = '600 11px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const w = ctx.measureText(label).width + 12
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.roundRect(c.x - w / 2, c.y + 22, w, 17, 6)
  ctx.fill()
  ctx.fillStyle = SKETCH_INK
  ctx.fillText(label, c.x, c.y + 25)
}

/** A little line-drawn propeller plane flying right; smoke trail and a spin when shot down. */
function drawPlane(
  ctx: CanvasRenderingContext2D,
  p: { x: number; y: number; angle: number; t: number; down: boolean; trail: [number, number][] },
): void {
  if (p.down) {
    p.trail.forEach(([x, y], i) => {
      const k = i / p.trail.length
      ctx.beginPath()
      ctx.arc(x - 6, y, 3 + 5 * (1 - k), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(134, 142, 150, ${0.35 * k})`
      ctx.fill()
    })
  }
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(p.angle)
  ctx.scale(PLANE_SCALE, PLANE_SCALE)
  ctx.strokeStyle = p.down ? '#e03131' : SKETCH_INK
  ctx.lineWidth = 1.8 / PLANE_SCALE
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = BACKGROUND
  // Body: rounded nose on the right, tapering to the tail on the left.
  ctx.beginPath()
  ctx.moveTo(-18, -2)
  ctx.quadraticCurveTo(4, -6, 14, -4)
  ctx.quadraticCurveTo(19, 0, 14, 4)
  ctx.quadraticCurveTo(0, 5, -18, 1)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  // Tail fin
  ctx.moveTo(-18, -2)
  ctx.lineTo(-20, -9)
  ctx.lineTo(-13, -3)
  // Wing (seen from the side, a bit below the middle)
  ctx.moveTo(-4, 2)
  ctx.lineTo(4, 2)
  ctx.lineTo(-1, 9)
  ctx.lineTo(-8, 9)
  ctx.closePath()
  // Window
  ctx.moveTo(9, -3)
  ctx.lineTo(9, 0)
  ctx.lineTo(13, 0)
  ctx.stroke()
  // Spinning propeller: a vertical line whose length flickers.
  const blade = 7 * Math.abs(Math.cos(p.t * 40))
  ctx.beginPath()
  ctx.moveTo(19, -blade)
  ctx.lineTo(19, blade)
  ctx.stroke()
  ctx.restore()
}

function drawBomb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = '#1b1c1f'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.fill()
  // Fuse spark, flickering.
  const flick = 0.6 + Math.random() * 0.6
  ctx.beginPath()
  ctx.arc(x + r * 0.6, y - r * 1.05, r * 0.45 * flick, 0, Math.PI * 2)
  ctx.fillStyle = Math.random() < 0.5 ? '#ffd43b' : '#ff922b'
  ctx.fill()
}

/** Flash + fireball that grows and fades, sparks flying out, a smoke puff left behind. */
function drawBlast(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number): void {
  const ease = 1 - (1 - t) ** 3
  const r = 10 + 42 * ease
  ctx.save()
  // Smoke
  ctx.globalAlpha = 0.45 * (1 - t)
  ctx.fillStyle = '#868e96'
  ctx.beginPath()
  ctx.arc(x, y - 10 * t, r * 1.15, 0, Math.PI * 2)
  ctx.fill()
  // Fireball
  ctx.globalAlpha = Math.max(0, 1 - t * 1.2)
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, '#fff3bf')
  g.addColorStop(0.35, '#ffd43b')
  g.addColorStop(0.7, '#ff6b00')
  g.addColorStop(1, 'rgba(224, 49, 49, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  // Sparks
  ctx.globalAlpha = Math.max(0, 1 - t)
  ctx.fillStyle = '#ff922b'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + seed * 6.283
    const d = (18 + 60 * (((seed * 97 + i * 0.37) % 1) * 0.6 + 0.4)) * ease
    ctx.beginPath()
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + 30 * t * t, 2.2 * (1 - t) + 0.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
