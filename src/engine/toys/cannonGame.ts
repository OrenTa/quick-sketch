import { screenToWorld, worldToScreen } from '../camera'
import { itemBounds, itemHitTest } from '../geometry'
import type { Rect, SceneItem } from '../types'
import {
  BLAST_MS,
  BOMB_GRAVITY_PX,
  BOMB_RADIUS_PX,
  CANNON_FOOT_PX,
  CANNON_GRAB_PX,
  CANNON_LIVES,
  DIVER_SPEED_PX,
  ENEMY_BOMB_RADIUS_PX,
  ENEMY_GRAVITY_PX,
  aimAt,
  cannonStruck,
  clampPower,
  fallCannon,
  launchVelocity,
  muzzle,
  hitPlane,
  planeHit,
  shouldDropBomb,
  stepBomb,
  stepDiver,
  stepPlane,
  trajectory,
  type Blast,
  type Bomb,
  type Cannon,
  type Plane,
} from './cannon'
import { FrameClock, groundY, type ToyHost } from './host'
import { MAX_TROOPERS, newTrooper, stepTrooper, survivors, trooperHit, type Trooper } from './paratroopers'
import type { CannonOverlay } from './toyArt'

const MAX_BOMBS = 20
/** Seconds of play before the planes start fighting back (bombs, kamikaze dives). */
const PEACEFUL_S = 15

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
 * they touch, and shoot down little planes crossing the sky (two hits each). After a while
 * the planes fight back: bombers drop bombs on the cannon (shoot them in the air) and the odd
 * kamikaze plane dives at it. Three hits and the game is over; click or Enter plays again.
 * Not part of the document.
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
  /** Bombs dropped by planes, falling toward the cannon. */
  private enemyBombs: Bomb[] = []
  /** Paratroopers dropped by planes, on their way to blow up the cannon. */
  private troopers: Trooper[] = []
  /** Paratroopers taken out. */
  private troopersDown = 0
  /** Times the cannon has been hit (CANNON_LIVES ends the game). */
  private cannonHits = 0
  private gameOver = false
  /** Seconds played since the cannon was placed (or the game restarted). */
  private playTime = 0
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
    return (
      this.out ||
      this.bombs.length > 0 ||
      this.enemyBombs.length > 0 ||
      this.blasts.length > 0 ||
      this.planes.length > 0 ||
      this.troopers.length > 0
    )
  }

  /** A new sketch was opened: everything goes. */
  reset(): void {
    this.cannon = null
    this.aiming = null
    this.bombs = []
    this.blasts = []
    this.planes = []
    this.planesDown = 0
    this.enemyBombs = []
    this.troopers = []
    this.troopersDown = 0
    this.cannonHits = 0
    this.gameOver = false
    this.playTime = 0
  }

  clearBombs(): void {
    this.bombs = []
    this.enemyBombs = []
    this.troopers = []
  }

  /** Play again after a game over: same cannon, fresh sky, full health. */
  private restart(): void {
    this.cannonHits = 0
    this.planesDown = 0
    this.troopersDown = 0
    this.gameOver = false
    this.playTime = 0
    this.planes = []
    this.enemyBombs = []
    this.troopers = []
    this.nextPlaneAt = performance.now() + 1200
    this.host.requestRender()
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
    if (this.gameOver && this.cannon) {
      this.restart()
      return false
    }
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
    if (this.gameOver) {
      if (key !== 'enter') return false
      this.restart()
      return true
    }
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
    if (!c || this.gameOver) return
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
    if (this.out && !this.gameOver) this.playTime += dt

    let booms = 0
    const boom = (x: number, y: number) => {
      booms++
      this.blasts.push({ x, y, start: now, seed: Math.random() })
      this.host.blast(x, y)
    }

    this.stepPlanes(now, dt, g, px, boom)
    this.stepEnemyBombs(dt, zoom, boom)
    this.stepTroopers(dt, px, boom)

    // The cannon's bombs: a plane, a falling enemy bomb, or a drawn item.
    const margin = view.maxX - view.minX
    const hits = new Set<string>()
    const shotBombs = new Set<Bomb>()
    const flying: Bomb[] = []
    const floor = groundY(this.host)
    const ground = { ground: true } as const
    for (const b of this.bombs) {
      const hit = stepBomb<string | Plane | Bomb | Trooper | typeof ground>(
        b,
        dt,
        g,
        (x, y, r) =>
          this.planes.find((p) => planeHit(p, x, y, r, zoom)) ??
          this.troopers.find((t) => trooperHit(t, x, y, r, px)) ??
          // Enemy bombs are small and moving: a generous touch counts.
          this.enemyBombs.find((e) => !shotBombs.has(e) && Math.hypot(e.x - x, e.y - y) <= (r + e.r) * 1.6) ??
          this.itemAt(x, y, r) ??
          // Bombs burst on the ground (so you can lob one onto paratroopers walking at you).
          (y + r >= floor ? ground : null),
      )
      if (hit === null) {
        if (b.y - b.r <= view.maxY && b.x >= view.minX - margin && b.x <= view.maxX + margin) flying.push(b)
        continue
      }
      boom(b.x, b.y)
      // Paratroopers caught in the cannon's explosion are out (a planted bomb is defused with its trooper).
      const left = survivors(this.troopers, b.x, b.y, px)
      if (left.length < this.troopers.length) {
        if (!this.gameOver) this.troopersDown += this.troopers.length - left.length
        this.troopers = left
      }
      if (typeof hit === 'string') hits.add(hit)
      else if ('ground' in hit || 'state' in hit) {
        // the ground, or a direct hit on a paratrooper: handled just above
      } else if ('diver' in hit) {
        if (hitPlane(hit, 120 * px)) this.planesDown++
      } else shotBombs.add(hit)
    }
    this.bombs = flying
    if (shotBombs.size) this.enemyBombs = this.enemyBombs.filter((e) => !shotBombs.has(e))
    this.blasts = this.blasts.filter((b) => now - b.start < BLAST_MS)
    if (booms) this.host.boomSound()
    if (hits.size) this.host.destroy(hits)
  }

  /** The cannon was hit by an enemy bomb or a kamikaze plane; the third hit ends the game. */
  private strikeCannon(boom: (x: number, y: number) => void): void {
    const c = this.cannon
    if (!c || this.gameOver) return
    this.cannonHits++
    if (this.cannonHits < CANNON_LIVES) return
    this.gameOver = true
    this.enemyBombs = []
    const s = CANNON_GRAB_PX / this.host.camera().zoom
    boom(c.x - s * 0.6, c.y - s * 0.3)
    boom(c.x + s * 0.6, c.y - s * 0.5)
  }

  /**
   * Paratroopers float down, walk to the cannon and plant a bomb; when its fuse runs out the
   * cannon takes a hit. After the game is over they land and stand still (planted bombs wait).
   */
  private stepTroopers(dt: number, px: number, boom: (x: number, y: number) => void): void {
    const c = this.cannon
    if (!this.out || !c) {
      this.troopers = []
      return
    }
    const world = {
      px,
      floorY: groundY(this.host),
      solid: (x: number, y: number, r: number) => this.itemAt(x, y, r) !== null,
      // After the game is over they still land, then just stand there.
      target: c.falling || this.gameOver ? null : { x: c.x, y: c.y, footY: c.y + CANNON_FOOT_PX * px },
    }
    const exploded: Trooper[] = []
    for (const tr of this.troopers) if (stepTrooper(tr, dt, world) === 'boom') exploded.push(tr)
    for (const tr of exploded) {
      if (!this.troopers.includes(tr)) continue // an earlier blast this frame already took them out
      this.troopers = this.troopers.filter((t) => t !== tr)
      boom(tr.x + tr.dir * 6 * px, tr.y - 6 * px)
      this.strikeCannon(boom)
    }
    // Lost far below the view (fell off the world): gone.
    const v = this.host.view()
    this.troopers = this.troopers.filter((t) => t.y < v.maxY + (v.maxY - v.minY))
  }

  /** Enemy bombs fall (slowly) and burst on the cannon, a drawn item, or the ground. */
  private stepEnemyBombs(dt: number, zoom: number, boom: (x: number, y: number) => void): void {
    const c = this.cannon
    if (!this.out || !c) {
      this.enemyBombs = []
      return
    }
    const g = ENEMY_GRAVITY_PX / zoom
    const floor = groundY(this.host)
    const falling: Bomb[] = []
    for (const b of this.enemyBombs) {
      const hit = stepBomb(b, dt, g, (x, y, r) =>
        cannonStruck(c, x, y, r, zoom) ? 'cannon' : y + r >= floor || this.itemAt(x, y, r) !== null ? 'ground' : null,
      )
      if (hit === null) {
        falling.push(b)
        continue
      }
      boom(b.x, b.y) // a drawing above the cannon shields it; the drawing itself is not harmed
      if (hit === 'cannon') this.strikeCannon(boom)
    }
    this.enemyBombs = falling
  }

  /**
   * Planes come from both sides while the cannon is out; ones already going down finish their fall.
   * Once the peaceful start is over, bombers drop bombs on the cannon and now and then a kamikaze
   * plane dives at it.
   */
  private stepPlanes(now: number, dt: number, g: number, px: number, boom: (x: number, y: number) => void): void {
    const view = this.host.view()
    const zoom = 1 / px
    const c = this.cannon
    const fighting = this.out && !this.gameOver && this.playTime >= PEACEFUL_S
    if (!this.out) this.planes = this.planes.filter((p) => p.down)
    else if (!this.gameOver && now >= this.nextPlaneAt) {
      this.nextPlaneAt = now + 2200 + Math.random() * 2800
      const base = { id: this.nextId++, vy: 0, t: 0, phase: Math.random() * 6.3, angle: 0, damaged: false, down: false, trail: [] }
      if (fighting && c && !this.planes.some((p) => p.diver && !p.down) && Math.random() < 0.25) {
        // Kamikaze: appears high above, somewhere across the sky, and dives at the cannon.
        const x = view.minX + Math.random() * (view.maxX - view.minX)
        const y = view.minY - 30 * px
        this.planes.push({ ...base, x, y, baseY: y, vx: c.x < x ? -1 : 1, diver: true, bombsLeft: 0, aimErr: 0 })
      } else {
        const top = view.minY + 110 * px // below the top toolbar and hint
        const y = top + Math.random() * (view.maxY - view.minY) * 0.3
        const dir = Math.random() < 0.5 ? 1 : -1
        const x = dir > 0 ? view.minX - 30 * px : view.maxX + 30 * px
        const vx = dir * (90 + Math.random() * 110) * px
        const bombsLeft = fighting && Math.random() < 0.6 ? 1 : 0
        // Some planes carry paratroopers and drop them somewhere over the screen.
        const troopersLeft = fighting && Math.random() < 0.4 ? 1 + (Math.random() < 0.35 ? 1 : 0) : 0
        const dropX = view.minX + (0.12 + Math.random() * 0.76) * (view.maxX - view.minX)
        this.planes.push({ ...base, x, y, baseY: y, vx, diver: false, bombsLeft, aimErr: (Math.random() - 0.5) * 90 * px, troopersLeft, dropX })
      }
    }
    const eg = ENEMY_GRAVITY_PX * px
    for (const p of this.planes) {
      if (p.diver && !p.down) {
        if (c && this.out && !this.gameOver) stepDiver(p, c.x, c.y, DIVER_SPEED_PX * px, dt)
        else {
          p.x += p.vx * dt
          p.y += p.vy * dt
        }
        if (c && this.out && !this.gameOver && cannonStruck(c, p.x, p.y, 10 * px, zoom)) {
          boom(p.x, p.y)
          p.down = true
          p.y = Infinity // gone in the blast (filtered out below)
          this.strikeCannon(boom)
        }
      } else stepPlane(p, dt, g * 0.5, 8 * px)
      if (fighting && !p.down && p.troopersLeft && p.dropX !== undefined && (p.x - p.dropX) * Math.sign(p.vx) >= 0) {
        if (this.troopers.length < MAX_TROOPERS) this.troopers.push(newTrooper(this.nextId++, p.x, p.y + 12 * px))
        p.troopersLeft--
        p.dropX += Math.sign(p.vx) * 70 * px // the next one jumps a little further on
      }
      if (fighting && c && shouldDropBomb(p, c, eg, zoom)) {
        p.bombsLeft--
        this.enemyBombs.push({ id: this.nextId++, x: p.x, y: p.y + 8 * px, vx: p.vx, vy: 0, r: ENEMY_BOMB_RADIUS_PX * px })
      }
      if (p.down || p.damaged) {
        p.trail.push([p.x, p.y])
        if (p.trail.length > (p.down ? 18 : 10)) p.trail.shift()
      }
    }
    // Gone once off the far side (or below the view).
    const m = 40 * px
    this.planes = this.planes.filter((p) => p.x - m < view.maxX && p.x + m > view.minX && p.y - m < view.maxY)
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
      const lives = CANNON_LIVES - this.cannonHits
      cannon = { x, y, angle: c.angle, power: c.power, aiming, path: this.gameOver ? [] : path, score: this.planesDown, troopers: this.troopersDown, damage: this.cannonHits, lives }
    }
    let gameOver: CannonOverlay['gameOver'] = null
    if (c && this.gameOver) {
      const v = this.host.view()
      const [x, y] = toScreen((v.minX + v.maxX) / 2, (v.minY + v.maxY) / 2)
      gameOver = { x, y, score: this.planesDown, troopers: this.troopersDown }
    }
    return {
      cannon,
      bombs: this.bombs.map((b) => {
        const [x, y] = toScreen(b.x, b.y)
        return { x, y, r: b.r * cam.zoom }
      }),
      enemyBombs: this.enemyBombs.map((b) => {
        const [x, y] = toScreen(b.x, b.y)
        return { x, y, r: b.r * cam.zoom }
      }),
      gameOver,
      troopers: this.troopers.map((t) => {
        const [x, y] = toScreen(t.x, t.y)
        return { x, y, state: t.state, t: t.t, dir: t.dir, fuse: t.fuse }
      }),
      planes: this.planes.map((p) => {
        const [x, y] = toScreen(p.x, p.y)
        return { x, y, angle: p.angle, t: p.t, dir: p.vx < 0 ? -1 : 1, diver: p.diver, damaged: p.damaged, down: p.down, trail: p.trail.map((q) => toScreen(...q)) }
      }),
      blasts: this.blasts.map((b) => {
        const [x, y] = toScreen(b.x, b.y)
        return { x, y, t: (now - b.start) / BLAST_MS, seed: b.seed }
      }),
    }
  }
}
