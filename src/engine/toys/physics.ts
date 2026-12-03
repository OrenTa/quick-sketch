import { curveGeometry, curveLineWidth } from '../curves'
import { flowLineWidth } from '../flow'
import { shapeSegments } from '../geometry'
import type { SceneItem } from '../types'

/**
 * A tiny 2D physics toy: balls with gravity bouncing off everything on the canvas.
 *
 * The drawing is turned into "colliders" — line segments with a thickness (capsules).
 * Each ball is a circle; every small time step it falls, moves, and is pushed out of any
 * capsule it overlaps, reflecting its velocity with some energy loss (restitution) and
 * rolling friction. A spatial grid keeps collision checks fast even with big drawings.
 * Units are world units; the caller scales gravity and speeds by the zoom.
 */

export interface Segment {
  ax: number
  ay: number
  bx: number
  by: number
  /** Half the line's thickness: the ball touches when center distance < r + thick. */
  thick: number
  /** Trampoline: a ball landing on top leaves at least this fast (world units / s), straight off the surface. */
  kick?: number
  /** Id of the drawing item this segment belongs to (for musical lines). */
  owner?: string
}

export interface Ball {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  /** Rotation, for drawing the spinning stripe. */
  angle: number
  color: string
  /** Being held by the pointer (not simulated yet). */
  held: boolean
  /** Bounciness: fraction of the approach speed kept after a bounce (0 = dead, ~1 = super ball). */
  bounce: number
  /** Fraction of along-the-surface speed kept after one second of rolling (absent = rubber ball). Marbles roll far. */
  roll?: number
  /** Drawn as a glass marble instead of a rubber ball. */
  marble?: boolean
  /** Moved by a machine (a marble-run elevator), not simulated. */
  carried?: boolean
}

/**
 * A moving part balls can hit (a seesaw plank, a wheel's spokes, an elevator). Each physics
 * step it moves first, then balls collide with its segments as they are now: a ball takes on
 * the surface's own speed at the contact, and the part feels the push back (`push`).
 */
export interface Body {
  /** Advance the part by `dt` seconds (it may also pick up or let go of balls). */
  step(dt: number, balls: Ball[], gravity: number): void
  /** The part's moving outline in its current pose. */
  segments(): readonly Segment[]
  /** Parts of it that never move (walls, a stand): plain obstacles. */
  fixedSegments?(): readonly Segment[]
  /** Quick reject: could a ball at (x, y) with radius r touch this part at all? */
  near?(x: number, y: number, r: number): boolean
  /** Velocity of the part's surface at a point. */
  velocityAt(x: number, y: number): [number, number]
  /** A ball at (x, y) touching the part changed its own velocity by (dvx, dvy). */
  push(x: number, y: number, dvx: number, dvy: number): void
}

/** Default fraction of the approach speed kept after a bounce (a rubber ball). */
export const RESTITUTION = 0.72
/** Highest allowed bounciness — at 1 a ball would never come to rest. */
export const MAX_BOUNCE = 0.95
/** Fraction of along-the-surface speed kept after one second of rolling contact. */
const ROLLING_KEEP_PER_SECOND = 0.55
/** Extra along-the-surface loss on a real impact. */
const IMPACT_FRICTION = 0.06
const CELL = 64

type Pt = [number, number]

function polySegments(pts: Pt[], thick: number, closed = false): Segment[] {
  const out: Segment[] = []
  for (let i = 1; i < pts.length; i++) out.push({ ax: pts[i - 1][0], ay: pts[i - 1][1], bx: pts[i][0], by: pts[i][1], thick })
  if (closed && pts.length > 2) {
    const a = pts[pts.length - 1]
    out.push({ ax: a[0], ay: a[1], bx: pts[0][0], by: pts[0][1], thick })
  }
  return out
}

function rectPoints(x: number, y: number, w: number, h: number): Pt[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
}

/** Rounded "pill" outline as a polygon. */
function stadiumPoints(x: number, y: number, w: number, h: number): Pt[] {
  const r = Math.min(h / 2, w / 2)
  const pts: Pt[] = []
  const arc = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= 8; i++) {
      const a = from + (i / 8) * Math.PI
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  }
  arc(x + w - r, y + r, -Math.PI / 2) // right end, top → bottom
  arc(x + r, y + r, Math.PI / 2) // left end, bottom → top
  return pts
}

/** Keep points at least `minGap` apart (pen strokes have many tiny steps). */
function decimate(pts: Pt[], minGap: number): Pt[] {
  if (pts.length <= 2) return pts
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [lx, ly] = out[out.length - 1]
    if (Math.hypot(pts[i][0] - lx, pts[i][1] - ly) >= minGap) out.push(pts[i])
  }
  out.push(pts[pts.length - 1])
  return out
}

/** The solid outline of an item, as segments a ball can hit. */
export function itemColliders(item: SceneItem): Segment[] {
  switch (item.type) {
    case 'stroke': {
      if (item.highlight) return [] // highlighter marks are just color, not walls
      const pts = decimate(item.points.map(([x, y]): Pt => [x, y]), 3)
      if (pts.length === 1) return [{ ax: pts[0][0], ay: pts[0][1], bx: pts[0][0], by: pts[0][1], thick: item.size * 0.4 }]
      return polySegments(pts, item.size * 0.4)
    }
    case 'shape':
      return shapeSegments(item).map(([ax, ay, bx, by]) => ({ ax, ay, bx, by, thick: item.size / 2 }))
    case 'text':
    case 'image':
    case 'icon':
      return polySegments(rectPoints(item.x, item.y, item.width, item.height), 0, true)
    case 'node': {
      const thick = flowLineWidth(item.size) / 2
      const { x, y, width: w, height: h } = item
      if (item.shape === 'decision') {
        return polySegments(
          [
            [x + w / 2, y],
            [x + w, y + h / 2],
            [x + w / 2, y + h],
            [x, y + h / 2],
          ],
          thick,
          true,
        )
      }
      return polySegments(item.shape === 'terminal' ? stadiumPoints(x, y, w, h) : rectPoints(x, y, w, h), thick, true)
    }
    case 'curve': {
      const { points } = curveGeometry(item.family, item.params)
      const step = Math.max(1, Math.ceil(points.length / 2500)) // dense curves: plenty of detail for a ball
      const thick = curveLineWidth(item) / 2
      const out: Segment[] = []
      let prev: Pt | null = null
      for (let i = 0; i < points.length; i += step) {
        const [nx, ny] = points[i]
        if (Number.isNaN(nx)) {
          prev = null
          continue
        }
        const p: Pt = [item.cx + nx * item.rx, item.cy + ny * item.ry]
        if (prev) out.push({ ax: prev[0], ay: prev[1], bx: p[0], by: p[1], thick })
        prev = p
      }
      return out
    }
    case 'connector':
      return polySegments(item.points, flowLineWidth(item.size) / 2)
  }
}

export interface StepOptions {
  /** Downward acceleration, world units / s². */
  gravity: number
  /** Below this approach speed a contact doesn't bounce (lets balls settle instead of jittering). */
  settleSpeed: number
  /** Called for each real impact with the approach speed (world units / s) and the segment hit (none for ball–ball). */
  onImpact?(ball: Ball, speed: number, seg?: Segment): void
}

export class PhysicsWorld {
  balls: Ball[] = []
  /** Moving parts (marble-run machines). */
  bodies: readonly Body[] = []
  private segs: Segment[] = []
  private grid = new Map<number, number[]>()
  private maxThick = 0
  private seen = new Int32Array(0)
  private stamp = 0
  private nextId = 1

  setColliders(segs: Segment[]): void {
    this.segs = segs
    this.grid.clear()
    this.maxThick = 0
    this.seen = new Int32Array(segs.length)
    segs.forEach((s, i) => {
      this.maxThick = Math.max(this.maxThick, s.thick)
      const x0 = Math.floor((Math.min(s.ax, s.bx) - s.thick) / CELL)
      const x1 = Math.floor((Math.max(s.ax, s.bx) + s.thick) / CELL)
      const y0 = Math.floor((Math.min(s.ay, s.by) - s.thick) / CELL)
      const y1 = Math.floor((Math.max(s.ay, s.by) + s.thick) / CELL)
      for (let cx = x0; cx <= x1; cx++) {
        for (let cy = y0; cy <= y1; cy++) {
          const k = cellKey(cx, cy)
          const list = this.grid.get(k)
          if (list) list.push(i)
          else this.grid.set(k, [i])
        }
      }
    })
  }

  addBall(ball: Omit<Ball, 'id' | 'angle' | 'bounce'> & { bounce?: number }): Ball {
    const bounce = Math.min(MAX_BOUNCE, Math.max(0, ball.bounce ?? RESTITUTION))
    const b: Ball = { ...ball, bounce, id: this.nextId++, angle: 0 }
    this.balls.push(b)
    return b
  }

  removeWhere(pred: (b: Ball) => boolean): void {
    this.balls = this.balls.filter((b) => !pred(b))
  }

  /** Advance the simulation by `dt` seconds (call with small steps, e.g. 1/480 s). */
  step(dt: number, opts: StepOptions): void {
    for (const body of this.bodies) body.step(dt, this.balls, opts.gravity)
    for (const b of this.balls) {
      if (b.held || b.carried) continue
      b.vy += opts.gravity * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
      // Two passes resolve corners where a ball touches two segments at once.
      for (let pass = 0; pass < 2; pass++) {
        this.collideWithSegments(b, dt, opts)
        for (const body of this.bodies) {
          if (body.near && !body.near(b.x, b.y, b.r)) continue
          for (const s of body.segments()) this.resolve(b, s, dt, opts, body)
          if (body.fixedSegments) for (const s of body.fixedSegments()) this.resolve(b, s, dt, opts)
        }
      }
      b.angle += (b.vx / b.r) * dt // roll: spin follows horizontal speed
    }
    this.collideBalls(opts)
  }

  private collideWithSegments(b: Ball, dt: number, opts: StepOptions): void {
    const reach = b.r + this.maxThick
    const x0 = Math.floor((b.x - reach) / CELL)
    const x1 = Math.floor((b.x + reach) / CELL)
    const y0 = Math.floor((b.y - reach) / CELL)
    const y1 = Math.floor((b.y + reach) / CELL)
    this.stamp++
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const list = this.grid.get(cellKey(cx, cy))
        if (!list) continue
        for (const i of list) {
          if (this.seen[i] === this.stamp) continue
          this.seen[i] = this.stamp
          this.resolve(b, this.segs[i], dt, opts)
        }
      }
    }
  }

  private resolve(b: Ball, s: Segment, dt: number, opts: StepOptions, body?: Body): void {
    // Closest point on the segment to the ball's center.
    const dx = s.bx - s.ax
    const dy = s.by - s.ay
    const lenSq = dx * dx + dy * dy
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((b.x - s.ax) * dx + (b.y - s.ay) * dy) / lenSq))
    const px = s.ax + t * dx
    const py = s.ay + t * dy
    let nx = b.x - px
    let ny = b.y - py
    const dist = Math.hypot(nx, ny)
    const minDist = b.r + s.thick
    if (dist >= minDist) return
    if (dist > 1e-9) {
      nx /= dist
      ny /= dist
    } else {
      // Center exactly on the line: push out along the segment's normal, against the motion.
      const len = Math.sqrt(lenSq) || 1
      nx = -dy / len
      ny = dx / len
      if (nx * b.vx + ny * b.vy > 0) {
        nx = -nx
        ny = -ny
      }
    }
    // Push out of the surface.
    b.x += nx * (minDist - dist)
    b.y += ny * (minDist - dist)

    // Work in the surface's frame: a moving part carries the ball along with it.
    const [svx, svy] = body ? body.velocityAt(px, py) : [0, 0]
    const rvx = b.vx - svx
    const rvy = b.vy - svy
    const vn = rvx * nx + rvy * ny // negative = moving into the surface
    if (vn >= 0) return
    const tx = rvx - vn * nx // along-the-surface velocity
    const ty = rvy - vn * ny
    const approach = -vn
    const impact = approach > opts.settleSpeed
    const bounce = impact ? b.bounce : 0
    const keep = Math.pow(b.roll ?? ROLLING_KEEP_PER_SECOND, dt) * (impact ? 1 - IMPACT_FRICTION : 1)
    const oldVx = b.vx
    const oldVy = b.vy
    let out = -vn * bounce // speed away from the surface
    if (s.kick && ny < -0.5) out = Math.max(out, s.kick)
    b.vx = svx + tx * keep + out * nx
    b.vy = svy + ty * keep + out * ny
    body?.push(px, py, b.vx - oldVx, b.vy - oldVy)
    if (impact) opts.onImpact?.(b, approach, s)
  }

  private collideBalls(opts: StepOptions): void {
    const balls = this.balls
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i]
        const c = balls[j]
        if (a.held || c.held || a.carried || c.carried) continue
        let nx = c.x - a.x
        let ny = c.y - a.y
        const dist = Math.hypot(nx, ny)
        const minDist = a.r + c.r
        if (dist >= minDist || dist < 1e-9) continue
        nx /= dist
        ny /= dist
        const push = (minDist - dist) / 2
        a.x -= nx * push
        a.y -= ny * push
        c.x += nx * push
        c.y += ny * push
        const rel = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny
        if (rel >= 0) continue // already separating
        // Equal masses: swap the normal components, with some energy loss (average bounciness).
        const impulse = (-(1 + (a.bounce + c.bounce) / 2) * rel) / 2
        a.vx -= impulse * nx
        a.vy -= impulse * ny
        c.vx += impulse * nx
        c.vy += impulse * ny
        if (-rel > opts.settleSpeed) opts.onImpact?.(a, -rel)
      }
    }
  }
}

function cellKey(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768)
}
