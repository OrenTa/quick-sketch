import { screenToWorld, worldToScreen } from '../camera'
import { itemBounds, itemHitTest } from '../geometry'
import type { Rect, SceneItem } from '../types'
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
import { FrameClock, groundY, type ToyHost } from './host'
import type { CannonOverlay } from './toyArt'

const MAX_BOMBS = 20

export interface CannonHost extends ToyHost {
  /** The cannon tool is active (the cannon only shows, and planes only fly, while it is). */
  toolActive(): boolean
  /** Item being edited in a text overlay: bombs pass through it. */
  editingId(): string | null
  fireSound(): void
  boomSound(): void
  /** Bombs hit these drawn items: blow them up (and let gravity act). */
  destroy(ids: Set<string>): void
  /** An explosion went off at (x, y), world units (e.g. to push balls away). */
  blast(x: number, y: number): void
  /** Gravity: settle everything on screen (the cannon was placed or picked up again). */
  settle(): void
  /** The cursor should change (hovering / grabbing the cannon). */
  cursorChanged(): void
}

/**
 * The cannon game: place a cannon (it drops onto whatever is below), aim it by dragging or
 * with the arrow keys, fire bombs that fly ballistically and blow up the first drawn item
 * they touch, and shoot down little planes crossing the sky. Not part of the document.
 */
export class CannonGame {
  private cannon: Cannon | null = null
  /** Dragging from the cannon aims it; a click without moving fires. */
  private aiming: { pointerId: number; start: [number, number]; moved: boolean } | null = null
  private overCannon = false
  /** Show the whole flight path until this time (after aiming with the keys). */
  private aimGuideUntil = 0
  private bombs: Bomb[] = []
  private blasts: Blast[] = []
  private planes: Plane[] = []
  private nextPlaneAt = 0
  private planesDown = 0
  private nextId = 0
  private clock = new FrameClock()
  /** Items + bounds a bomb can hit; rebuilt after the scene changes. */
  private targets: { item: SceneItem; b: Rect }[] | null = null

  constructor(private host: CannonHost) {}

  /** The cannon is placed and its tool is active. */
  private get out(): boolean {
    return this.cannon !== null && this.host.toolActive()
  }

  /** A drag that aims the cannon is in progress. */
  get isAiming(): boolean {
    return this.aiming !== null
  }

  /** Show a pointer cursor (over the cannon, or aiming it). */
  get wantsPointer(): boolean {
    return this.overCannon || this.aiming !== null
  }

  get hasBombs(): boolean {
    return this.bombs.length > 0
  }

  /** Needs a new frame: something is flying, exploding, or the cannon is out (planes keep coming). */
  get animating(): boolean {
    return this.out || this.bombs.length > 0 || this.blasts.length > 0 || this.planes.length > 0
  }

  /** A new sketch was opened: everything goes. */
  reset(): void {
    this.cannon = null
    this.aiming = null
    this.bombs = []
    this.blasts = []
    this.planes = []
    this.planesDown = 0
  }

  clearBombs(): void {
    this.bombs = []
  }

  /** The drawing changed: bombs hit it as it is now, and the cannon may have lost its ground. */
  sceneChanged(): void {
    this.targets = null
    if (this.cannon) this.cannon.falling = true
  }

  /** Any tool was picked. Picking the cannon tool again lets gravity settle everything. */
  toolChanged(cannonTool: boolean, canSettle: boolean): void {
    this.aiming = null
    this.overCannon = false
    if (cannonTool && this.cannon && canSettle) this.host.settle()
  }

  // ---- input -------------------------------------------------------------------

  /** Click on the cannon to grab it (drag aims, click fires), elsewhere to place it. Returns true to capture the pointer. */
  pointerDown(pointerId: number, sx: number, sy: number): boolean {
    if (this.cannon && this.isOverCannon(sx, sy)) {
      this.aiming = { pointerId, start: [sx, sy], moved: false }
      this.host.requestRender()
      return true
    }
    // Place the cannon here (or move it), keeping its aim; it drops onto whatever is below.
    const [x, y] = screenToWorld(this.host.camera(), sx, sy)
    this.cannon = { angle: -Math.PI / 4, power: 0.6, ...this.cannon, x, y, falling: true, vy: 0 }
    this.host.settle() // gravity is on while the cannon is out
    this.nextPlaneAt = Math.max(this.nextPlaneAt, performance.now() + 1200)
    this.setOver(true)
    this.host.requestRender()
    return false
  }

  /** Returns true if this pointer is aiming the cannon (the event is handled). */
  pointerMove(pointerId: number, sx: number, sy: number): boolean {
    if (this.aiming?.pointerId === pointerId && this.cannon) {
      const a = this.aiming
      if (Math.hypot(sx - a.start[0], sy - a.start[1]) > 4) a.moved = true
      if (a.moved) Object.assign(this.cannon, aimAt(this.cannon, ...screenToWorld(this.host.camera(), sx, sy), this.host.camera().zoom))
      this.host.requestRender()
      return true
    }
    if (this.out && !this.aiming) this.setOver(this.isOverCannon(sx, sy))
    return false
  }

  /** Releasing without dragging fires. Returns true if this pointer was aiming. */
  pointerUp(pointerId: number): boolean {
    if (this.aiming?.pointerId !== pointerId) return false
    const { moved } = this.aiming
    this.aiming = null
    if (!moved) this.fire()
    this.host.requestRender()
    return true
  }

  /** ←/→ turn the barrel, ↑/↓ change the power (⇧ for bigger steps), Enter fires. Returns true if handled. */
  keyDown(key: string, shift: boolean): boolean {
    const c = this.cannon
    if (!c || !this.out) return false
    const turn = ((shift ? 10 : 2) * Math.PI) / 180
    const step = shift ? 0.2 : 0.05
    const actions: Record<string, () => void> = {
      arrowleft: () => (c.angle -= turn),
      arrowright: () => (c.angle += turn),
      arrowup: () => (c.power = clampPower(c.power + step)),
      arrowdown: () => (c.power = clampPower(c.power - step)),
      enter: () => this.fire(),
    }
    if (!actions[key]) return false
    actions[key]()
    this.aimGuideUntil = performance.now() + 1200 // show the full flight while adjusting
    this.host.requestRender()
    return true
  }

  private isOverCannon(sx: number, sy: number): boolean {
    if (!this.cannon) return false
    const [cx, cy] = worldToScreen(this.host.camera(), this.cannon.x, this.cannon.y)
    return Math.hypot(sx - cx, sy - cy) <= CANNON_GRAB_PX
  }

  private setOver(over: boolean): void {
    if (over === this.overCannon) return
    this.overCannon = over
    this.host.cursorChanged()
  }

  private fire(): void {
    const c = this.cannon
    if (!c) return
    const zoom = this.host.camera().zoom
    const [x, y] = muzzle(c, zoom)
    const [vx, vy] = launchVelocity(c, zoom)
    if (this.bombs.length >= MAX_BOMBS) this.bombs.shift()
    this.bombs.push({ id: this.nextId++, x, y, vx, vy, r: BOMB_RADIUS_PX / zoom })
    this.host.fireSound()
    this.host.requestRender()
  }

  // ---- simulation --------------------------------------------------------------

  /** The drawn item a circle at (x, y) touches, topmost first. */
  private itemAt(x: number, y: number, r: number): string | null {
    this.targets ??= this.host.items().map((item) => ({ item, b: itemBounds(item) }))
    const editing = this.host.editingId()
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const { item, b } = this.targets[i]
      if (x < b.minX - r || x > b.maxX + r || y < b.minY - r || y > b.maxY + r) continue
      if (item.id === editing) continue
      if (itemHitTest(item, x, y, r)) return item.id
    }
    return null
  }

  /**
   * Advance to now: the cannon dropping onto its ground, planes flying (or falling), and
   * bombs — a bomb that touches a plane shoots it down; one that touches a drawn item blows it up.
   */
  step(now: number): void {
    if (!this.animating) {
      this.clock.reset()
      return
    }
    const dt = this.clock.tick(now)
    const zoom = this.host.camera().zoom
    const g = BOMB_GRAVITY_PX / zoom
    const view = this.host.view()
    const px = 1 / zoom // one screen pixel in world units

    if (this.cannon?.falling) fallCannon(this.cannon, dt, g, zoom, groundY(this.host), (x, y, r) => this.itemAt(x, y, r) !== null)

    this.stepPlanes(now, dt, g, px)

    const margin = view.maxX - view.minX
    const hits = new Set<string>()
    let booms = 0
    const flying: Bomb[] = []
    for (const b of this.bombs) {
      const hit = stepBomb(b, dt, g, (x, y, r) => this.planes.find((p) => planeHit(p, x, y, r, zoom)) ?? this.itemAt(x, y, r))
      if (hit === null) {
        if (b.y - b.r <= view.maxY && b.x >= view.minX - margin && b.x <= view.maxX + margin) flying.push(b)
        continue
      }
      booms++
      this.blasts.push({ x: b.x, y: b.y, start: now, seed: Math.random() })
      this.host.blast(b.x, b.y)
      if (typeof hit === 'string') hits.add(hit)
      else {
        hit.down = true
        hit.vy = -120 * px // a little jolt up, then down it goes
        this.planesDown++
      }
    }
    this.bombs = flying
    this.blasts = this.blasts.filter((b) => now - b.start < BLAST_MS)
    if (booms) this.host.boomSound()
    if (hits.size) this.host.destroy(hits)
  }

  /** Planes come while the cannon is out; ones already going down finish their fall. */
  private stepPlanes(now: number, dt: number, g: number, px: number): void {
    const view = this.host.view()
    if (!this.out) this.planes = this.planes.filter((p) => p.down)
    else if (now >= this.nextPlaneAt) {
      this.nextPlaneAt = now + 2200 + Math.random() * 2800
      const top = view.minY + 110 * px // below the top toolbar and hint
      const y = top + Math.random() * (view.maxY - view.minY) * 0.3
      const vx = (90 + Math.random() * 110) * px
      this.planes.push({ id: this.nextId++, x: view.minX - 30 * px, y, baseY: y, vx, vy: 0, t: 0, phase: Math.random() * 6.3, angle: 0, down: false, trail: [] })
    }
    for (const p of this.planes) {
      stepPlane(p, dt, g * 0.5, 8 * px)
      if (p.down) {
        p.trail.push([p.x, p.y])
        if (p.trail.length > 18) p.trail.shift()
      }
    }
    this.planes = this.planes.filter((p) => p.x - 40 * px < view.maxX && p.y - 40 * px < view.maxY)
  }

  /** What to draw this frame, in screen px. */
  overlay(now: number): CannonOverlay {
    const cam = this.host.camera()
    const toScreen = (x: number, y: number) => worldToScreen(cam, x, y)
    const c = this.out ? this.cannon! : null
    let cannon: CannonOverlay['cannon'] = null
    if (c) {
      const [x, y] = toScreen(c.x, c.y)
      // While aiming, show the whole flight; otherwise just the first stretch.
      const aiming = !!this.aiming?.moved || now < this.aimGuideUntil
      const path = trajectory(c, cam.zoom, aiming ? 2.5 : 0.28).map((p) => toScreen(...p))
      cannon = { x, y, angle: c.angle, power: c.power, aiming, path, score: this.planesDown }
    }
    return {
      cannon,
      bombs: this.bombs.map((b) => {
        const [x, y] = toScreen(b.x, b.y)
        return { x, y, r: b.r * cam.zoom }
      }),
      planes: this.planes.map((p) => {
        const [x, y] = toScreen(p.x, p.y)
        return { x, y, angle: p.angle, t: p.t, down: p.down, trail: p.trail.map((q) => toScreen(...q)) }
      }),
      blasts: this.blasts.map((b) => {
        const [x, y] = toScreen(b.x, b.y)
        return { x, y, t: (now - b.start) / BLAST_MS, seed: b.seed }
      }),
    }
  }
}
