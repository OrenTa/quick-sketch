import { worldToScreen } from '../camera'
import { itemBounds, itemHitTest } from '../geometry'
import type { Rect, SceneItem } from '../types'
import type { Ghost } from './clearAnimation'
import { FrameClock, groundY, type ToyHost } from './host'
import {
  PADDLE_BALL_R_PX,
  PADDLE_H_PX,
  PADDLE_KEY_SPEED_PX,
  PADDLE_LIVES,
  PADDLE_MAX_SPEED_PX,
  PADDLE_SPEED_PX,
  PADDLE_SPEEDUP,
  PADDLE_W_PX,
  awayFrom,
  clampPaddle,
  reflect,
  stepPaddleBall,
  type PaddleBall,
} from './paddle'
import type { PaddleOverlay } from './paddleArt'
import { itemColliders } from './physics'

const POP_MS = 420
const GHOST_MS = 260
/** After a pop the ball keeps at least this much of its speed going up or down (no endless sideways rallies). */
const MIN_VERTICAL = 0.3

export interface PaddleHost extends ToyHost {
  /** The paddle tool is active (the game only runs while it is). */
  toolActive(): boolean
  /** Item being edited in a text overlay: the ball passes through it. */
  editingId(): string | null
  /** Remove popped items; `join` adds them to the previous undo step (same game). */
  pop(ids: Set<string>, join: boolean): void
  popSound(): void
  /** Ball hit the paddle / a wall: intensity 0–1, pitch ~1. */
  tock(intensity: number, pitch: number): void
}

/**
 * The paddle game: a paddle slides along the bottom of the view (mouse or ← →); Space launches
 * a ball that bounces off the view edges and the paddle and pops the drawn items it touches.
 * Miss it and you lose a ball (3 per game). Everything popped in one game undoes in one step.
 * Not part of the document.
 */
export class PaddleGame {
  /** Paddle center, world x. */
  private paddleX: number | null = null
  private ball: (PaddleBall & { stuck: boolean; speedPx: number }) | null = null
  private lives = PADDLE_LIVES
  private popped = 0
  private card: 'over' | 'cleared' | null = null
  private keys = { left: false, right: false }
  private pops: { x: number; y: number; start: number; color: string; seed: number }[] = []
  private ghosts: { item: SceneItem; cx: number; cy: number; start: number }[] = []
  /** The next pop joins the previous undo step (an earlier pop of this game is on top of the history). */
  private joinNext = false
  private ownChange = false
  private clock = new FrameClock()
  private targets: { item: SceneItem; b: Rect }[] | null = null

  constructor(private host: PaddleHost) {}

  private get out(): boolean {
    return this.host.toolActive()
  }

  get animating(): boolean {
    return this.out || this.pops.length > 0 || this.ghosts.length > 0
  }

  /** A new sketch was opened. */
  reset(): void {
    this.newGame()
    this.pops = []
    this.ghosts = []
  }

  private newGame(): void {
    this.ball = null
    this.lives = PADDLE_LIVES
    this.popped = 0
    this.card = null
    this.joinNext = false
  }

  /** Picking the paddle tool starts a fresh game; leaving it ends the game. */
  toolChanged(paddleTool: boolean): void {
    this.keys = { left: false, right: false }
    this.newGame()
    if (paddleTool) this.paddleX = null // centered on the first frame
    this.host.requestRender()
  }

  /** The drawing changed. Anything but our own pop (an undo, say) starts a new undo step. */
  sceneChanged(): void {
    this.targets = null
    if (!this.ownChange) this.joinNext = false
  }

  // ---- input -------------------------------------------------------------------

  /** The mouse moves the paddle. */
  pointerMove(wx: number): void {
    if (!this.out) return
    this.paddleX = wx
    this.host.requestRender()
  }

  /** A click launches the ball (or plays again from a card). */
  pointerDown(): void {
    if (!this.out) return
    if (this.card) this.restart()
    else this.launch()
  }

  /** ← → move, Space launches, Enter plays again. Returns true if handled. */
  keyDown(key: string): boolean {
    if (!this.out) return false
    if (key === 'arrowleft') this.keys.left = true
    else if (key === 'arrowright') this.keys.right = true
    else if (key === 'space') {
      if (this.card) this.restart()
      else this.launch()
    } else if (key === 'enter' && this.card) this.restart()
    else return false
    this.host.requestRender()
    return true
  }

  keyUp(key: string): void {
    if (key === 'arrowleft') this.keys.left = false
    else if (key === 'arrowright') this.keys.right = false
  }

  releaseKeys(): void {
    this.keys = { left: false, right: false }
  }

  private restart(): void {
    const cleared = this.card === 'cleared'
    this.card = null
    this.ball = null
    if (!cleared) {
      this.lives = PADDLE_LIVES
      this.popped = 0
    }
    this.host.requestRender()
  }

  private launch(): void {
    const b = this.ball
    if (!b || !b.stuck) return
    const zoom = this.host.camera().zoom
    b.stuck = false
    // Straight up with a little random lean, so every launch is a bit different.
    const a = (Math.random() - 0.5) * 0.6
    b.vx = (Math.sin(a) * b.speedPx) / zoom
    b.vy = (-Math.cos(a) * b.speedPx) / zoom
  }

  // ---- simulation --------------------------------------------------------------

  private itemAt(x: number, y: number, r: number): SceneItem | null {
    this.targets ??= this.host.items().map((item) => ({ item, b: itemBounds(item) }))
    const editing = this.host.editingId()
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const { item, b } = this.targets[i]
      if (x < b.minX - r || x > b.maxX + r || y < b.minY - r || y > b.maxY + r) continue
      if (item.id === editing) continue
      if (itemHitTest(item, x, y, r)) return item
    }
    return null
  }

  /** Anything left to pop on screen? */
  private anythingVisible(): boolean {
    const v = this.host.view()
    const editing = this.host.editingId()
    return this.host.items().some((item) => {
      if (item.id === editing) return false
      const b = itemBounds(item)
      return b.maxX >= v.minX && b.minX <= v.maxX && b.maxY >= v.minY && b.minY <= v.maxY
    })
  }

  private geometry() {
    const zoom = this.host.camera().zoom
    const px = 1 / zoom
    const view = this.host.view()
    const halfW = (PADDLE_W_PX / 2) * px
    const paddleY = groundY(this.host)
    this.paddleX = clampPaddle(this.paddleX ?? (view.minX + view.maxX) / 2, halfW, view.minX, view.maxX)
    return { zoom, px, view, halfW, paddleY, paddleX: this.paddleX }
  }

  step(now: number): void {
    const dt = this.clock.tick(now)
    this.pops = this.pops.filter((p) => now - p.start < POP_MS)
    this.ghosts = this.ghosts.filter((g) => now - g.start < GHOST_MS)
    if (!this.out) {
      this.ball = null
      if (!this.animating) this.clock.reset()
      return
    }
    const { zoom, px, view, halfW, paddleY } = this.geometry()

    // Arrow keys slide the paddle.
    const dir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0)
    if (dir) this.paddleX = clampPaddle(this.paddleX! + dir * PADDLE_KEY_SPEED_PX * px * dt, halfW, view.minX, view.maxX)
    const paddleX = this.paddleX!

    if (this.card) return
    const r = PADDLE_BALL_R_PX * px
    if (!this.ball) this.ball = { x: paddleX, y: paddleY - r, vx: 0, vy: 0, r, stuck: true, speedPx: PADDLE_SPEED_PX }
    const b = this.ball
    b.r = r
    if (b.stuck) {
      b.x = paddleX
      b.y = paddleY - r
      return
    }
    // Keep a constant on-screen speed, whatever the zoom.
    const sp = Math.hypot(b.vx, b.vy) || 1
    b.vx = (b.vx / sp) * (b.speedPx / zoom)
    b.vy = (b.vy / sp) * (b.speedPx / zoom)

    const res = stepPaddleBall(b, dt, { minX: view.minX, maxX: view.maxX, minY: view.minY, paddleX, paddleY, halfW }, (x, y, rr) =>
      this.itemAt(x, y, rr),
    )
    if (res.kind === 'paddle') this.host.tock(0.45, 1)
    else if (res.kind === 'wall') this.host.tock(0.18, 1.35)
    else if (res.kind === 'hit') this.popItem(res.target, now)

    if (b.y - b.r > view.maxY) {
      // Missed.
      this.lives--
      this.host.tock(0.5, 0.5)
      this.ball = null
      if (this.lives <= 0) this.card = 'over'
    }
  }

  private popItem(item: SceneItem, now: number): void {
    const b = this.ball!
    const n = awayFrom(itemColliders(item), b.x, b.y) ?? [-Math.sign(b.vx) || 0, -Math.sign(b.vy) || 1]
    let [vx, vy] = reflect(b.vx, b.vy, n[0], n[1])
    const sp = Math.hypot(vx, vy) || 1
    if (Math.abs(vy) < sp * MIN_VERTICAL) {
      vy = (vy < 0 || (vy === 0 && n[1] < 0) ? -1 : 1) * sp * MIN_VERTICAL
      vx = Math.sign(vx || 1) * Math.sqrt(sp * sp - vy * vy)
    }
    b.vx = vx
    b.vy = vy
    b.speedPx = Math.min(PADDLE_MAX_SPEED_PX, b.speedPx * PADDLE_SPEEDUP)

    const bounds = itemBounds(item)
    const cx = (bounds.minX + bounds.maxX) / 2
    const cy = (bounds.minY + bounds.maxY) / 2
    this.pops.push({ x: b.x, y: b.y, start: now, color: item.type === 'image' ? '#f08c00' : item.color, seed: Math.random() })
    this.ghosts.push({ item, cx, cy, start: now })
    this.popped++
    this.host.popSound()
    this.ownChange = true
    try {
      this.host.pop(new Set([item.id]), this.joinNext)
    } finally {
      this.ownChange = false
    }
    this.joinNext = true
    if (!this.anythingVisible()) {
      this.card = 'cleared'
      this.ball = null
    }
  }

  /** Popped items swelling and fading for a moment. */
  ghostFrames(now: number): Ghost[] {
    return this.ghosts.map((g) => {
      const t = Math.min(1, (now - g.start) / GHOST_MS)
      return { item: g.item, cx: g.cx, cy: g.cy, dx: 0, dy: 0, rot: 0, scale: 1 + 0.35 * t, alpha: 1 - t }
    })
  }

  /** What to draw this frame, in screen px. */
  overlay(now: number): PaddleOverlay | null {
    if (!this.out && this.pops.length === 0) return null
    const cam = this.host.camera()
    const s = (x: number, y: number) => worldToScreen(cam, x, y)
    const pops = this.pops.map((p) => {
      const [x, y] = s(p.x, p.y)
      return { x, y, t: (now - p.start) / POP_MS, color: p.color, seed: p.seed }
    })
    if (!this.out) return { paddle: null, ball: null, pops, label: null, card: null }
    const { view, halfW, paddleY, paddleX } = this.geometry()
    const [x, y] = s(paddleX - halfW, paddleY)
    const [vr, vb] = s(view.maxX, view.maxY)
    const [vl, vt] = s(view.minX, view.minY)
    const ball = this.ball ? (() => {
      const [bx, by] = s(this.ball!.x, this.ball!.y)
      return { x: bx, y: by, r: PADDLE_BALL_R_PX, stuck: this.ball!.stuck }
    })() : null
    return {
      paddle: { x, y, w: PADDLE_W_PX, h: PADDLE_H_PX },
      ball,
      pops,
      label: { x: vr - 20, y: vb - 44, popped: this.popped, lives: this.lives },
      card: this.card ? { kind: this.card, x: (vl + vr) / 2, y: (vt + vb) / 2, popped: this.popped } : null,
    }
  }
}
