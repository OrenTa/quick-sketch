import { FrameClock, type ToyHost } from './host'
import { PhysicsWorld, itemColliders, type Ball } from './physics'

// In screen pixels (converted to world units with the current zoom).
const BALL_RADIUS_PX = 11
const GRAVITY_PX = 2200 // px/s²
const SETTLE_PX = 45 // px/s — slower contacts don't bounce
const MAX_THROW_PX = 2600 // px/s
const PHYSICS_DT = 1 / 480 // small steps so fast balls can't skip through thin lines
const MAX_BALLS = 30
const BALL_COLORS = ['#e03131', '#f08c00', '#2f9e44', '#1971c2', '#7048e8', '#e64980', '#fab005', '#12b886']

export interface BallHost extends ToyHost {
  /** Bounciness for the next ball (undefined = default). */
  nextBounce(): number | undefined
  /** Impact sound: intensity 0–1, pitch ~1. */
  bounceSound(intensity: number, pitch: number): void
}

/**
 * The bouncy-ball toy: click to drop a ball, drag and let go to throw it. Balls bounce off
 * everything drawn and fall off the bottom of the view. Not part of the document.
 */
export class BallToy {
  private world = new PhysicsWorld()
  private collidersDirty = true
  private clock = new FrameClock()
  private colorIndex = 0
  /** Ball being held (click-and-drag throws it). */
  private held: { pointerId: number; ball: Ball; samples: [t: number, x: number, y: number][] } | null = null

  constructor(private host: BallHost) {}

  get balls(): readonly Ball[] {
    return this.world.balls
  }

  get holding(): boolean {
    return this.held !== null
  }

  get animating(): boolean {
    return this.world.balls.length > 0
  }

  /** The drawing changed: rebuild what the balls bounce off. */
  sceneChanged(): void {
    this.collidersDirty = true
  }

  clear(): void {
    this.world.balls = []
    this.held = null
  }

  /** Grab a new ball at (x, y); releasing drops it (or throws it, if the pointer was moving). */
  grab(pointerId: number, x: number, y: number, time: number): void {
    if (this.world.balls.length >= MAX_BALLS) this.world.balls.shift()
    const color = BALL_COLORS[this.colorIndex++ % BALL_COLORS.length]
    const r = BALL_RADIUS_PX / this.host.camera().zoom
    const ball = this.world.addBall({ x, y, vx: 0, vy: 0, r, color, held: true, bounce: this.host.nextBounce() })
    this.held = { pointerId, ball, samples: [[time, x, y]] }
    this.host.requestRender()
  }

  /** Move the held ball; false if this pointer isn't holding one. */
  drag(pointerId: number, x: number, y: number, time: number): boolean {
    if (this.held?.pointerId !== pointerId) return false
    const { ball, samples } = this.held
    ball.x = x
    ball.y = y
    samples.push([time, x, y])
    if (samples.length > 8) samples.shift()
    this.host.requestRender()
    return true
  }

  /** Let go: the ball flies off with the pointer's recent speed. False if this pointer isn't holding one. */
  release(pointerId: number, time: number): boolean {
    if (this.held?.pointerId !== pointerId) return false
    const { ball, samples } = this.held
    this.held = null
    // Throw velocity: pointer movement over roughly the last 80 ms.
    const [t1, x1, y1] = samples[samples.length - 1]
    const first = samples.find(([t]) => t1 - t <= 80) ?? samples[samples.length - 1]
    const dt = (t1 - first[0]) / 1000
    let vx = dt > 0.005 ? (x1 - first[1]) / dt : 0
    let vy = dt > 0.005 ? (y1 - first[2]) / dt : 0
    const max = MAX_THROW_PX / this.host.camera().zoom
    const speed = Math.hypot(vx, vy)
    if (speed > max) {
      vx *= max / speed
      vy *= max / speed
    }
    // A pointer that stopped before letting go just drops the ball.
    if (time - t1 > 60) vx = vy = 0
    Object.assign(ball, { vx, vy, held: false })
    this.clock.reset()
    this.host.requestRender()
    return true
  }

  /** An explosion at (x, y) pushes nearby balls away. */
  blast(x: number, y: number): void {
    const zoom = this.host.camera().zoom
    const reach = 90 / zoom
    for (const ball of this.world.balls) {
      const dx = ball.x - x
      const dy = ball.y - y
      const d = Math.hypot(dx, dy)
      if (ball.held || d > reach) continue
      const kick = ((1 - d / reach) * 1400) / zoom
      ball.vx += (dx / (d || 1)) * kick
      ball.vy += (dy / (d || 1)) * kick - kick * 0.3
    }
  }

  /** Advance the balls to now; drop the ones that fell below the view. */
  step(now: number): void {
    if (!this.animating) {
      this.clock.reset()
      return
    }
    const dt = this.clock.tick(now)
    if (this.collidersDirty) {
      this.world.setColliders(this.host.items().flatMap(itemColliders))
      this.collidersDirty = false
    }
    const zoom = this.host.camera().zoom
    const opts = {
      gravity: GRAVITY_PX / zoom,
      settleSpeed: SETTLE_PX / zoom,
      onImpact: (b: Ball, speed: number) => this.host.bounceSound((speed * zoom) / 1500, BALL_RADIUS_PX / (b.r * zoom)),
    }
    const steps = Math.ceil(dt / PHYSICS_DT)
    for (let i = 0; i < steps; i++) this.world.step(dt / steps, opts)
    const view = this.host.view()
    const margin = view.maxX - view.minX
    this.world.removeWhere((b) => !b.held && (b.y - b.r > view.maxY || b.x < view.minX - margin || b.x > view.maxX + margin))
  }
}
