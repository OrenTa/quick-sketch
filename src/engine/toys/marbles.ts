import { screenToWorld, worldToScreen } from '../camera'
import type { SpawnOptions } from './balls'
import type { ToyHost } from './host'
import { Elevator, makePart, type MarblePart, type MarblePartKind } from './marbleParts'
import type { Body } from './physics'

/**
 * Marble run: spouts that let marbles out one by one onto whatever you've drawn, plus
 * machines (elevator, seesaw, water wheel — see marbleParts.ts). In this tool a drag draws a
 * pen line (ramps, cups); a click on empty space adds the chosen part; drag a part to move it
 * (an elevator's head resizes it); click a part to take it away. The marbles are balls in the
 * shared ball world, so they also hit thrown balls and ring musical lines.
 * All of it is part of the moment, not the sketch (not saved). It keeps running while you use
 * other tools (draw new ramps, …); a spout stops only when clicked away (in this tool), and
 * everything goes with a new sketch.
 */

const INTERVAL_MS = 1400
const MAX_SPOUTS = 6
const MAX_PARTS = 12
const HIT_PX = 22
const PART_PAD_PX = 6
const CLICK_PX = 4
const MARBLE_PX = 7
export const SPOUT_COLORS = ['#1971c2', '#e03131', '#2f9e44', '#f08c00', '#7048e8', '#e64980']

/** What a click on empty space adds. */
export type MarbleTool = 'spout' | MarblePartKind

export interface MarbleHost extends ToyHost {
  /** Is the marble tool picked? (Only then can spouts and parts be added, moved or removed.) */
  toolActive(): boolean
  spawn(x: number, y: number, o: SpawnOptions): void
  /** A bell rang: its note (index into the pentatonic SCALE) and how hard (0–1). */
  ring?(note: number, intensity: number): void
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

type Grab =
  | { kind: 'spout'; spout: Spout }
  | { kind: 'part'; part: MarblePart; resize: boolean }

export class MarbleRun {
  spouts: Spout[] = []
  parts: MarblePart[] = []
  private nextId = 1
  private colorIndex = 0
  private drag: { pointerId: number; grab: Grab; start: [number, number]; last: [number, number]; moved: boolean } | null = null
  private hover: Grab | null = null

  constructor(private host: MarbleHost) {}

  get dragging(): boolean {
    return this.drag !== null
  }

  /** Is the pointer over a spout or part (show a grab cursor)? */
  get wantsPointer(): boolean {
    return this.hover !== null || this.drag !== null
  }

  /** Is the pointer on an elevator's head (resize cursor)? */
  get wantsResize(): boolean {
    const g = this.drag?.grab ?? this.hover
    return g?.kind === 'part' && g.resize
  }

  get animating(): boolean {
    return this.spouts.length > 0 || this.parts.length > 0
  }

  /** The moving parts the balls hit. */
  bodies(): readonly Body[] {
    return this.parts
  }

  /** Add what the bar has chosen at a world point. */
  add(kind: MarbleTool, wx: number, wy: number, now: number): void {
    if (kind === 'spout') return this.addSpout(wx, wy, now)
    if (this.parts.length >= MAX_PARTS) this.parts.shift()?.release()
    const view = this.host.view()
    // Open toward the middle of the view, where the run usually is.
    const opensRight = wx < (view.minX + view.maxX) / 2
    this.parts.push(makePart(kind, wx, wy, 1 / this.host.camera().zoom, opensRight, { ring: (n, i) => this.host.ring?.(n, i) }))
    this.host.requestRender()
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

  /** Spout or part under a screen point, topmost first. */
  private grabAt(sx: number, sy: number): Grab | null {
    const spout = this.spoutAt(sx, sy)
    if (spout) return { kind: 'spout', spout }
    const cam = this.host.camera()
    const [wx, wy] = screenToWorld(cam, sx, sy)
    const pad = PART_PAD_PX / cam.zoom
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const hit = this.parts[i].hit(wx, wy, pad)
      if (hit) return { kind: 'part', part: this.parts[i], resize: hit === 'top' }
    }
    return null
  }

  /** Press on a spout or part starts moving it; false if the press missed them all. */
  pointerDown(pointerId: number, sx: number, sy: number): boolean {
    if (!this.host.toolActive()) return false
    const grab = this.grabAt(sx, sy)
    if (!grab) return false
    const w = screenToWorld(this.host.camera(), sx, sy)
    this.drag = { pointerId, grab, start: [sx, sy], last: w, moved: false }
    this.host.requestRender()
    return true
  }

  /** Drag a spout or part, or track what is hovered. True when a drag consumed the move. */
  pointerMove(pointerId: number, sx: number, sy: number): boolean {
    const d = this.drag
    if (d && d.pointerId === pointerId) {
      if (Math.hypot(sx - d.start[0], sy - d.start[1]) > CLICK_PX) d.moved = true
      if (d.moved) {
        const [wx, wy] = screenToWorld(this.host.camera(), sx, sy)
        const dx = wx - d.last[0]
        const dy = wy - d.last[1]
        d.last = [wx, wy]
        const g = d.grab
        if (g.kind === 'spout') {
          g.spout.x += dx
          g.spout.y += dy
        } else if (g.resize && g.part instanceof Elevator) g.part.setTop(wy)
        else g.part.moveBy(dx, dy)
        this.host.requestRender()
      }
      return true
    }
    const hover = this.host.toolActive() ? this.grabAt(sx, sy) : null
    if (!sameGrab(hover, this.hover)) {
      this.hover = hover
      this.host.requestRender()
    }
    return false
  }

  /** End a drag; a click (no movement) removes the spout or part. False if this pointer wasn't dragging. */
  pointerUp(pointerId: number): boolean {
    const d = this.drag
    if (!d || d.pointerId !== pointerId) return false
    this.drag = null
    if (!d.moved) {
      const g = d.grab
      if (g.kind === 'spout') this.spouts = this.spouts.filter((s) => s !== g.spout)
      else {
        g.part.release()
        this.parts = this.parts.filter((p) => p !== g.part)
      }
      this.hover = null
    }
    this.host.requestRender()
    return true
  }

  /** Let marbles out of every spout that is due. Spouts keep running in every tool until clicked away. */
  step(now: number): void {
    for (const s of this.spouts) {
      if (now < s.next) continue
      // Don't catch up after a pause (tool switch, hidden tab): one marble, then the normal pace.
      s.next = Math.max(s.next + INTERVAL_MS, now + INTERVAL_MS * 0.5)
      const g = this.drag?.grab
      if (g?.kind === 'spout' && g.spout === s && this.drag?.moved) continue
      s.lastAt = now
      this.host.spawn(s.x, s.y, {
        radiusPx: MARBLE_PX,
        color: s.color,
        bounce: 0.3,
        roll: 0.8,
        vx: (Math.random() - 0.5) * 20,
        marble: true,
      })
    }
  }

  /** Spouts to draw (screen px). */
  overlay(now: number): SpoutArt[] | null {
    if (this.spouts.length === 0) return null
    const cam = this.host.camera()
    const g = this.drag?.grab ?? this.hover
    return this.spouts.map((s) => {
      const [x, y] = worldToScreen(cam, s.x, s.y)
      const age = (now - s.lastAt) / 250
      return { x, y, color: s.color, pulse: age < 1 ? 1 - age : 0, hover: g?.kind === 'spout' && g.spout === s }
    })
  }

  /** Machines to draw (world coordinates). */
  partsArt(): { parts: readonly MarblePart[]; hoverId: number | null } | null {
    if (this.parts.length === 0) return null
    const g = this.drag?.grab ?? this.hover
    return { parts: this.parts, hoverId: g?.kind === 'part' ? g.part.id : null }
  }

  /** The tool was put down: forget any half-done drag or hover (the run itself keeps going). */
  toolLeft(): void {
    this.drag = null
    this.hover = null
  }

  /** Remove the spouts (each marble run starts with none). */
  clearSpouts(): void {
    this.spouts = []
    if (this.drag?.grab.kind === 'spout') this.drag = null
    this.hover = null
    this.host.requestRender()
  }

  /** Remove the machines. */
  clearParts(): void {
    for (const p of this.parts) p.release()
    this.parts = []
    if (this.drag?.grab.kind === 'part') this.drag = null
    this.hover = null
    this.host.requestRender()
  }

  /** Everything (a new sketch). */
  clear(): void {
    this.clearSpouts()
    this.clearParts()
    this.drag = null
  }
}

function sameGrab(a: Grab | null, b: Grab | null): boolean {
  if (!a || !b) return a === b
  if (a.kind === 'spout' || b.kind === 'spout') return a.kind === b.kind && (a as { spout: Spout }).spout === (b as { spout: Spout }).spout
  return a.part === b.part && a.resize === b.resize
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
