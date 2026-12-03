import type { Ball, Body, Segment } from './physics'

/**
 * Marble-run machines (pure — no DOM): moving parts in the ball world.
 *  - Elevator: marbles roll or drop into the opening at its foot; buckets on a belt lift them
 *    one at a time and tip them out over the top onto a little chute.
 *  - Seesaw: a plank on a pivot that marbles tip one way, then the other.
 *  - Wheel: a free-spinning paddle wheel that falling marbles turn (a water wheel).
 * Sizes are in screen px times `s` (world units per screen px when the part was placed), so a
 * part looks the same size as the marbles whatever the zoom was.
 */

export type MarblePartKind = 'elevator' | 'seesaw' | 'wheel'

type Pt = [number, number]

const MARBLE_R = 7
const WALL = 2.5

let nextPartId = 1

function seg(ax: number, ay: number, bx: number, by: number, thick: number): Segment {
  return { ax, ay, bx, by, thick }
}

// ---- elevator ------------------------------------------------------------------------------

const SHAFT_W = 22 // inner width: one marble with a little play
const LIFT_PX_S = 85 // belt speed, px/s
const BUCKET_GAP = 46 // px between buckets
const MOUTH = 24 // height of the opening under the front wall
const LIP = 38 // how far the intake floor reaches out
const LIP_RISE = 12
const CHUTE = 40
const CHUTE_DROP = 12
export const ELEVATOR_MIN_PX = 90
export const ELEVATOR_DEFAULT_PX = 260

export class Elevator implements Body {
  readonly kind = 'elevator'
  readonly id = nextPartId++
  /** Belt travel since the last bucket came round (world units). */
  phase = 0
  private carried: { ball: Ball }[] = []
  private walls: Segment[] = []

  /**
   * @param x shaft center; `bottom` / `top` world y of its foot and head
   * @param dir side the opening and the exit chute face: 1 = right, -1 = left
   * @param s world units per screen px
   */
  constructor(
    public x: number,
    public bottom: number,
    public top: number,
    public dir: 1 | -1,
    readonly s: number,
  ) {
    this.rebuild()
  }

  get halfWidth(): number {
    return (SHAFT_W / 2) * this.s
  }

  /** Where the bottom bucket's marble sits; buckets go up from here. */
  private get startY(): number {
    return this.bottom - (MARBLE_R + 2) * this.s
  }

  private get gap(): number {
    return BUCKET_GAP * this.s
  }

  moveBy(dx: number, dy: number): void {
    this.x += dx
    this.bottom += dy
    this.top += dy
    for (const c of this.carried) {
      c.ball.x += dx
      c.ball.y += dy
    }
    this.rebuild()
  }

  setTop(y: number): void {
    this.top = Math.min(y, this.bottom - ELEVATOR_MIN_PX * this.s)
    this.rebuild()
  }

  /** Fixed walls: back wall, front wall over the opening, intake floor, exit chute. */
  rebuild(): void {
    const { x, bottom, top, dir, s } = this
    const hw = this.halfWidth
    const t = (WALL / 2) * s
    const back = x - dir * hw
    const front = x + dir * hw
    this.walls = [
      seg(back, bottom, back, top - 18 * s, t),
      seg(front, bottom - MOUTH * s, front, top, t),
      seg(back, bottom, front + dir * LIP * s, bottom - LIP_RISE * s, t),
      seg(front, top, front + dir * CHUTE * s, top + CHUTE_DROP * s, t),
    ]
    // Keep carried marbles in the shaft if it moved.
    for (const c of this.carried) c.ball.x = x
  }

  fixedSegments(): readonly Segment[] {
    return this.walls
  }

  near(x: number, y: number, r: number): boolean {
    const reach = r + (LIP + CHUTE) * this.s
    return Math.abs(x - this.x) <= reach && y >= this.top - reach && y <= this.bottom + reach
  }

  segments(): readonly Segment[] {
    return []
  }

  velocityAt(): [number, number] {
    return [0, 0]
  }

  push(): void {}

  /** Buckets' marble-center heights, bottom first (for drawing). */
  bucketYs(): number[] {
    const out: number[] = []
    for (let y = this.startY - this.phase; y >= this.top - MARBLE_R * this.s; y -= this.gap) out.push(y)
    return out
  }

  /** Is this ball waiting in the opening at the foot? */
  private inIntake(b: Ball): boolean {
    return (
      !b.carried &&
      !b.held &&
      Math.abs(b.x - this.x) <= this.halfWidth + 3 * this.s &&
      b.y >= this.bottom - MOUTH * this.s &&
      b.y <= this.bottom + b.r
    )
  }

  step(dt: number, balls: Ball[]): void {
    const rise = LIFT_PX_S * this.s * dt
    this.phase += rise
    if (this.phase >= this.gap) {
      this.phase -= this.gap
      // A new bucket at the bottom scoops up one waiting marble.
      const ball = balls.find((b) => this.inIntake(b))
      if (ball) {
        ball.carried = true
        ball.vx = 0
        ball.vy = 0
        ball.x = this.x
        ball.y = this.startY - this.phase
        this.carried.push({ ball })
      }
    }
    const headY = this.top - (MARBLE_R + 3) * this.s
    for (const c of this.carried) {
      c.ball.y -= rise
      c.ball.x = this.x
      c.ball.angle += dt * 2
    }
    // At the head, tip the marble out over the front wall onto the chute.
    this.carried = this.carried.filter(({ ball }) => {
      if (!balls.includes(ball)) return false // gone (too many marbles)
      if (ball.y > headY) return true
      ball.carried = false
      ball.x = this.x + this.dir * (this.halfWidth + ball.r + WALL * this.s + 1 * this.s)
      ball.y = this.top - ball.r - 1 * this.s
      ball.vx = this.dir * 60 * this.s
      ball.vy = 0
      return false
    })
  }

  /** Let go of every marble on the belt (the tool was switched away). */
  release(): void {
    for (const { ball } of this.carried) ball.carried = false
    this.carried = []
  }

  /** Is a world point on this elevator? 'top' = its head grip (drag to resize). */
  hit(wx: number, wy: number, pad: number): 'top' | 'body' | null {
    const hw = this.halfWidth + pad
    if (Math.abs(wx - this.x) <= hw && Math.abs(wy - (this.top - 10 * this.s)) <= 10 * this.s + pad) return 'top'
    const minX = Math.min(this.x - hw, this.x + this.dir * (this.halfWidth + LIP * this.s))
    const maxX = Math.max(this.x + hw, this.x + this.dir * (this.halfWidth + LIP * this.s))
    if (wx >= minX && wx <= maxX && wy >= this.top && wy <= this.bottom + pad) return 'body'
    return null
  }
}

// ---- seesaw and wheel (rotors) ------------------------------------------------------------

const SEESAW_HALF = 80
const SEESAW_LIMIT = 0.38 // radians each way
const STAND_H = 26
const WHEEL_R = 50
const WHEEL_HUB = 7
const WHEEL_SPOKES = 6

/** A rigid part turning about a pivot: a seesaw plank, or a wheel's spokes. */
export class Rotor implements Body {
  readonly id = nextPartId++
  omega = 0
  private segs: Segment[] = []
  private stand: Segment[] = []

  constructor(
    readonly kind: 'seesaw' | 'wheel',
    public x: number,
    public y: number,
    readonly s: number,
    public angle = kind === 'seesaw' ? SEESAW_LIMIT : 0,
  ) {
    this.rebuild()
  }

  get radius(): number {
    return (this.kind === 'seesaw' ? SEESAW_HALF : WHEEL_R) * this.s
  }

  /** Moment of inertia, in marble masses × world units². */
  private get inertia(): number {
    const r = this.radius
    return this.kind === 'seesaw' ? (4 * r * r) / 3 : 3 * r * r
  }

  /** Spoke / plank end points in the current pose: pairs [from, to]. */
  arms(): [Pt, Pt][] {
    const { x, y, angle } = this
    const r = this.radius
    if (this.kind === 'seesaw') {
      const c = Math.cos(angle)
      const sn = Math.sin(angle)
      return [
        [
          [x - c * r, y - sn * r],
          [x + c * r, y + sn * r],
        ],
      ]
    }
    const hub = WHEEL_HUB * this.s
    const out: [Pt, Pt][] = []
    for (let i = 0; i < WHEEL_SPOKES; i++) {
      const a = angle + (i / WHEEL_SPOKES) * Math.PI * 2
      out.push([
        [x + Math.cos(a) * hub, y + Math.sin(a) * hub],
        [x + Math.cos(a) * r, y + Math.sin(a) * r],
      ])
    }
    return out
  }

  /** The seesaw's A-frame stand (feet), or null for a wheel. */
  standPoints(): [Pt, Pt, Pt] | null {
    if (this.kind !== 'seesaw') return null
    const h = STAND_H * this.s
    return [
      [this.x - h * 0.6, this.y + h],
      [this.x, this.y + 3 * this.s],
      [this.x + h * 0.6, this.y + h],
    ]
  }

  moveBy(dx: number, dy: number): void {
    this.x += dx
    this.y += dy
    this.rebuild()
  }

  rebuild(): void {
    const t = (this.kind === 'seesaw' ? 3 : 2) * this.s
    this.segs = this.arms().map(([a, b]) => seg(a[0], a[1], b[0], b[1], t))
    const st = this.standPoints()
    this.stand = st ? [seg(...st[0], ...st[1], WALL * this.s), seg(...st[1], ...st[2], WALL * this.s)] : []
  }

  fixedSegments(): readonly Segment[] {
    return this.stand
  }

  near(x: number, y: number, r: number): boolean {
    return Math.hypot(x - this.x, y - this.y) <= this.radius + r + STAND_H * this.s
  }

  segments(): readonly Segment[] {
    return this.segs
  }

  velocityAt(px: number, py: number): [number, number] {
    return [-this.omega * (py - this.y), this.omega * (px - this.x)]
  }

  push(px: number, py: number, dvx: number, dvy: number): void {
    // The ball gained (dvx, dvy); the part gets the opposite push at the contact.
    const torque = (px - this.x) * -dvy - (py - this.y) * -dvx
    this.omega += torque / this.inertia
  }

  step(dt: number): void {
    // Bearings: a seesaw stops quickly, a wheel coasts.
    this.omega *= Math.pow(this.kind === 'seesaw' ? 0.25 : 0.55, dt)
    this.angle += this.omega * dt
    if (this.kind === 'seesaw' && Math.abs(this.angle) > SEESAW_LIMIT) {
      // Hit the stop: a small knock back.
      this.angle = Math.sign(this.angle) * SEESAW_LIMIT
      if (this.omega * this.angle > 0) this.omega *= -0.15
    }
    if (this.kind === 'wheel') this.angle %= Math.PI * 2
    this.rebuild()
  }

  release(): void {}

  hit(wx: number, wy: number, pad: number): 'body' | null {
    const r = this.radius + pad
    if (this.kind === 'wheel') return Math.hypot(wx - this.x, wy - this.y) <= r ? 'body' : null
    return Math.abs(wx - this.x) <= r && wy >= this.y - r * Math.sin(SEESAW_LIMIT) - pad && wy <= this.y + STAND_H * this.s + pad
      ? 'body'
      : null
  }
}

export type MarblePart = Elevator | Rotor

/** Make a part centered on a world point (an elevator stands on it). `s` = world units per screen px. */
export function makePart(kind: MarblePartKind, x: number, y: number, s: number, opensRight: boolean): MarblePart {
  if (kind === 'elevator') return new Elevator(x, y, y - ELEVATOR_DEFAULT_PX * s, opensRight ? 1 : -1, s)
  return new Rotor(kind, x, y, s)
}

// ---- drawing ------------------------------------------------------------------------------

const INK = '#1e1e1e'

/** Draw the parts in world coordinates (the camera is already applied). */
export function drawParts(ctx: CanvasRenderingContext2D, parts: readonly MarblePart[], zoom: number, hoverId: number | null): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const p of parts) {
    const hover = p.id === hoverId
    const lw = (hover ? 2.6 : 2) / zoom
    ctx.strokeStyle = INK
    ctx.lineWidth = lw
    if (p instanceof Elevator) drawElevator(ctx, p, lw, hover)
    else drawRotor(ctx, p, lw, hover)
  }
  ctx.restore()
}

function drawElevator(ctx: CanvasRenderingContext2D, e: Elevator, lw: number, hover: boolean): void {
  const s = e.s
  const hw = e.halfWidth
  // Shaft background.
  ctx.fillStyle = hover ? '#fff4e0' : 'rgba(255,255,255,0.75)'
  ctx.fillRect(e.x - hw, e.top - 18 * s, hw * 2, e.bottom - e.top + 18 * s)
  // Belt: a thin chain up the middle-back.
  ctx.save()
  ctx.strokeStyle = '#adb5bd'
  ctx.lineWidth = lw * 0.8
  ctx.setLineDash([4 * s, 4 * s])
  ctx.lineDashOffset = e.phase
  const beltX = e.x - e.dir * (hw - 3 * s)
  ctx.beginPath()
  ctx.moveTo(beltX, e.bottom - 2 * s)
  ctx.lineTo(beltX, e.top - 12 * s)
  ctx.stroke()
  ctx.restore()
  // Buckets.
  ctx.strokeStyle = '#1971c2'
  ctx.lineWidth = lw
  const bw = (MARBLE_R + 2) * s
  for (const y of e.bucketYs()) {
    const by = y + (MARBLE_R + 1) * s
    ctx.beginPath()
    ctx.moveTo(e.x - bw, by - 5 * s)
    ctx.lineTo(e.x - bw + 2 * s, by)
    ctx.lineTo(e.x + bw - 2 * s, by)
    ctx.lineTo(e.x + bw, by - 5 * s)
    ctx.stroke()
  }
  // Walls, intake floor and exit chute.
  ctx.strokeStyle = INK
  ctx.lineWidth = lw * 1.2
  for (const w of e.fixedSegments()) {
    ctx.beginPath()
    ctx.moveTo(w.ax, w.ay)
    ctx.lineTo(w.bx, w.by)
    ctx.stroke()
  }
  // Head: a small pulley cap with a grip (drag to resize).
  ctx.lineWidth = lw
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(e.x, e.top - 12 * s, 6 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(e.x, e.top - 12 * s, 1.5 * s, 0, Math.PI * 2)
  ctx.fillStyle = INK
  ctx.fill()
  // Little arrow on the shaft: "up".
  const ay = (e.top + e.bottom) / 2
  ctx.strokeStyle = '#1971c2'
  ctx.beginPath()
  ctx.moveTo(e.x + e.dir * (hw + 9 * s), ay + 8 * s)
  ctx.lineTo(e.x + e.dir * (hw + 9 * s), ay - 8 * s)
  ctx.moveTo(e.x + e.dir * (hw + 5 * s), ay - 4 * s)
  ctx.lineTo(e.x + e.dir * (hw + 9 * s), ay - 8 * s)
  ctx.lineTo(e.x + e.dir * (hw + 13 * s), ay - 4 * s)
  ctx.stroke()
}

function drawRotor(ctx: CanvasRenderingContext2D, r: Rotor, lw: number, hover: boolean): void {
  const s = r.s
  const stand = r.standPoints()
  if (stand) {
    ctx.fillStyle = hover ? '#fff4e0' : '#ffffff'
    ctx.beginPath()
    ctx.moveTo(...stand[0])
    ctx.lineTo(...stand[1])
    ctx.lineTo(...stand[2])
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  } else {
    // Wheel rim (drawn faintly; only the spokes are solid).
    ctx.save()
    ctx.strokeStyle = hover ? '#f08c00' : '#ced4da'
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.strokeStyle = r.kind === 'seesaw' ? '#c2410c' : '#1971c2'
  ctx.lineWidth = (r.kind === 'seesaw' ? 6 : 4) * s
  for (const [a, b] of r.arms()) {
    ctx.beginPath()
    ctx.moveTo(...a)
    ctx.lineTo(...b)
    ctx.stroke()
  }
  // Paddle tips on the wheel.
  if (r.kind === 'wheel') {
    ctx.fillStyle = '#1971c2'
    for (const [, b] of r.arms()) {
      ctx.beginPath()
      ctx.arc(b[0], b[1], 3 * s, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Pivot pin.
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = INK
  ctx.lineWidth = lw
  ctx.beginPath()
  ctx.arc(r.x, r.y, 4 * s, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}
