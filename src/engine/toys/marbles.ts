import { screenToWorld, worldToScreen } from '../camera'
import type { SpawnOptions } from './balls'
import type { ToyHost } from './host'

/**
 * Marble run: spouts that drop a marble every half second onto whatever you've drawn.
 * Draw ramps, funnels and cups (in this tool a drag draws a pen line), click empty space to
 * add a spout, drag a spout to move it, click it to take it away. The marbles themselves are
 * balls in the shared ball world, so they also hit thrown balls and ring musical lines.
 * Spouts are part of the moment, not the sketch (not saved), and only run in this tool.
 */

const INTERVAL_MS = 520
const MAX_SPOUTS = 6
const HIT_PX = 22
const CLICK_PX = 4
const MARBLE_PX = 7
export const SPOUT_COLORS = ['#1971c2', '#e03131', '#2f9e44', '#f08c00', '#7048e8', '#e64980']

export interface MarbleHost extends ToyHost {
  toolActive(): boolean
  spawn(x: number, y: number, o: SpawnOptions): void
}

export interface Spout {
  id: number
  /** The mouth, where marbles come out (world units). */
  x: number
  y: number
  color: string
  /** performance.now() of the next marble. */
  next: number
  /** When the last marble came out (for the little "pop" at the mouth). */
  lastAt: number
}

export interface SpoutArt {
  x: number
  y: number
  color: string
  /** 0–1: how fresh the last marble is (1 = just dropped). */
  pulse: number
  hover: boolean
}

export class MarbleRun {
  spouts: Spout[] = []
  private nextId = 1
  private colorIndex = 0
  private drag: { pointerId: number; spout: Spout; start: [number, number]; moved: boolean; dx: number; dy: number } | null = null
  private hoverId: number | null = null

  constructor(private host: MarbleHost) {}

  get dragging(): boolean {
    return this.drag !== null
  }

  /** Is the pointer over a spout (show a grab cursor)? */
  get wantsPointer(): boolean {
    return this.hoverId !== null || this.drag !== null
  }

  get animating(): boolean {
    return this.host.toolActive() && this.spouts.length > 0
  }

  addSpout(wx: number, wy: number, now: number): void {
    if (this.spouts.length >= MAX_SPOUTS) this.spouts.shift()
    const color = SPOUT_COLORS[this.colorIndex++ % SPOUT_COLORS.length]
    this.spouts.push({ id: this.nextId++, x: wx, y: wy, color, next: now + 150, lastAt: -Infinity })
    this.host.requestRender()
  }

  /** Spout under a screen point, topmost first. */
  spoutAt(sx: number, sy: number): Spout | null {
    const cam = this.host.camera()
    for (let i = this.spouts.length - 1; i >= 0; i--) {
      const s = this.spouts[i]
      const [px, py] = worldToScreen(cam, s.x, s.y)
      // The hopper sits above the mouth: test a box around it.
      if (Math.abs(sx - px) <= HIT_PX && sy >= py - HIT_PX * 1.6 && sy <= py + HIT_PX * 0.5) return s
    }
    return null
  }

  /** Press on a spout starts moving it; false if the press missed every spout. */
  pointerDown(pointerId: number, sx: number, sy: number): boolean {
    const spout = this.spoutAt(sx, sy)
    if (!spout) return false
    const [wx, wy] = screenToWorld(this.host.camera(), sx, sy)
    this.drag = { pointerId, spout, start: [sx, sy], moved: false, dx: spout.x - wx, dy: spout.y - wy }
    this.host.requestRender()
    return true
  }

  /** Drag a spout, or track which spout is hovered. True when a drag consumed the move. */
  pointerMove(pointerId: number, sx: number, sy: number): boolean {
    const d = this.drag
    if (d && d.pointerId === pointerId) {
      if (Math.hypot(sx - d.start[0], sy - d.start[1]) > CLICK_PX) d.moved = true
      if (d.moved) {
        const [wx, wy] = screenToWorld(this.host.camera(), sx, sy)
        d.spout.x = wx + d.dx
        d.spout.y = wy + d.dy
        this.host.requestRender()
      }
      return true
    }
    const hover = this.spoutAt(sx, sy)?.id ?? null
    if (hover !== this.hoverId) {
      this.hoverId = hover
      this.host.requestRender()
    }
    return false
  }

  /** End a spout drag; a click (no movement) removes the spout. False if this pointer wasn't dragging one. */
  pointerUp(pointerId: number): boolean {
    const d = this.drag
    if (!d || d.pointerId !== pointerId) return false
    this.drag = null
    if (!d.moved) {
      this.spouts = this.spouts.filter((s) => s !== d.spout)
      this.hoverId = null
    }
    this.host.requestRender()
    return true
  }

  /** Let marbles out of every spout that is due. Spouts only run while the tool is active. */
  step(now: number): void {
    if (!this.host.toolActive()) return
    for (const s of this.spouts) {
      if (now < s.next) continue
      // Don't catch up after a pause (tool switch, hidden tab): one marble, then the normal pace.
      s.next = Math.max(s.next + INTERVAL_MS, now + INTERVAL_MS * 0.5)
      if (this.drag?.spout === s && this.drag.moved) continue
      s.lastAt = now
      this.host.spawn(s.x, s.y, {
        radiusPx: MARBLE_PX,
        color: s.color,
        bounce: 0.3,
        roll: 0.8,
        vx: (Math.random() - 0.5) * 40,
        marble: true,
      })
    }
  }

  /** What to draw (screen px), or null outside the tool. */
  overlay(now: number): SpoutArt[] | null {
    if (!this.host.toolActive() || this.spouts.length === 0) return null
    const cam = this.host.camera()
    return this.spouts.map((s) => {
      const [x, y] = worldToScreen(cam, s.x, s.y)
      const age = (now - s.lastAt) / 250
      return { x, y, color: s.color, pulse: age < 1 ? 1 - age : 0, hover: s.id === this.hoverId || this.drag?.spout === s }
    })
  }

  clear(): void {
    this.spouts = []
    this.drag = null
    this.hoverId = null
  }
}

/** A line-drawn hopper above each mouth, with marbles waiting inside. Screen CSS px. */
export function drawSpouts(ctx: CanvasRenderingContext2D, spouts: readonly SpoutArt[]): void {
  for (const s of spouts) {
    ctx.save()
    ctx.translate(s.x, s.y)
    // Hopper: wide top, narrow mouth.
    ctx.beginPath()
    ctx.moveTo(-17, -30)
    ctx.lineTo(17, -30)
    ctx.lineTo(6, -9)
    ctx.lineTo(6, -2)
    ctx.lineTo(-6, -2)
    ctx.lineTo(-6, -9)
    ctx.closePath()
    ctx.fillStyle = s.hover ? '#fff4e0' : '#ffffff'
    ctx.fill()
    // Waiting marbles.
    for (const [mx, my] of [[-7, -24], [1, -25], [8, -23], [-2, -17]] as const) {
      ctx.beginPath()
      ctx.arc(mx, my, 3.6, 0, Math.PI * 2)
      ctx.fillStyle = s.color
      ctx.fill()
    }
    ctx.beginPath()
    ctx.moveTo(-17, -30)
    ctx.lineTo(17, -30)
    ctx.lineTo(6, -9)
    ctx.lineTo(6, -2)
    ctx.lineTo(-6, -2)
    ctx.lineTo(-6, -9)
    ctx.closePath()
    ctx.lineJoin = 'round'
    ctx.lineWidth = s.hover ? 2.5 : 2
    ctx.strokeStyle = '#1e1e1e'
    ctx.stroke()
    if (s.pulse > 0) {
      ctx.beginPath()
      ctx.arc(0, 2, 6 + (1 - s.pulse) * 8, 0, Math.PI * 2)
      ctx.strokeStyle = s.color
      ctx.globalAlpha = s.pulse * 0.7
      ctx.lineWidth = 2
      ctx.stroke()
    }
    ctx.restore()
  }
}
