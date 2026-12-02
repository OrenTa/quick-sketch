import { worldToScreen } from '../camera'
import type { ToyHost } from './host'

/**
 * Laser pointer: a glowing red mark for pointing things out (on a screen share, say).
 * Draw while holding the button; the mark stays for a moment after you let go, then fades
 * away. While drawing a long time, the oldest part of the trail melts off. Nothing is saved
 * and nothing goes into undo. Points live in world units so a pan keeps them in place.
 */

const HOLD_MS = 1100 // after letting go, before fading starts
const FADE_MS = 650
const TAIL_MS = 2600 // while drawing, older points melt away
export const LASER_COLOR = '#ff2a2a'

interface Trail {
  pointerId: number | null
  points: { x: number; y: number; t: number }[]
  endedAt: number | null
}

export interface LaserOverlay {
  trails: { points: [number, number][]; alpha: number }[]
  /** The red dot under the pointer (screen px), when hovering in the tool. */
  dot: [number, number] | null
}

export class LaserPointer {
  private trails: Trail[] = []

  constructor(private host: ToyHost) {}

  get animating(): boolean {
    return this.trails.length > 0
  }

  down(pointerId: number, x: number, y: number, now: number): void {
    this.trails.push({ pointerId, points: [{ x, y, t: now }], endedAt: null })
    this.host.requestRender()
  }

  /** False if this pointer isn't drawing a trail. */
  move(pointerId: number, x: number, y: number, now: number): boolean {
    const trail = this.trails.find((t) => t.pointerId === pointerId)
    if (!trail) return false
    trail.points.push({ x, y, t: now })
    this.host.requestRender()
    return true
  }

  up(pointerId: number, now: number): boolean {
    const trail = this.trails.find((t) => t.pointerId === pointerId)
    if (!trail) return false
    trail.pointerId = null
    trail.endedAt = now
    this.host.requestRender()
    return true
  }

  clear(): void {
    this.trails = []
  }

  overlay(now: number, hover: [number, number] | null): LaserOverlay | null {
    // Melt the old tail of trails still being drawn; forget trails that have faded out.
    for (const t of this.trails) {
      if (t.endedAt === null) while (t.points.length > 2 && now - t.points[0].t > TAIL_MS) t.points.shift()
    }
    this.trails = this.trails.filter((t) => t.endedAt === null || now - t.endedAt < HOLD_MS + FADE_MS)
    if (this.trails.length === 0 && !hover) return null
    const cam = this.host.camera()
    return {
      trails: this.trails.map((t) => ({
        points: t.points.map((p) => worldToScreen(cam, p.x, p.y)),
        alpha: t.endedAt === null ? 1 : Math.max(0, Math.min(1, 1 - (now - t.endedAt - HOLD_MS) / FADE_MS)),
      })),
      dot: hover,
    }
  }
}

/** Glowing red trails and the pointer dot, in screen CSS px. */
export function drawLaser(ctx: CanvasRenderingContext2D, o: LaserOverlay): void {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const t of o.trails) {
    if (t.alpha <= 0) continue
    ctx.globalAlpha = t.alpha
    const path = new Path2D()
    const [first, ...rest] = t.points
    path.moveTo(first[0], first[1])
    if (rest.length === 0) path.lineTo(first[0] + 0.01, first[1])
    for (const [x, y] of rest) path.lineTo(x, y)
    ctx.shadowColor = LASER_COLOR
    ctx.shadowBlur = 14
    ctx.strokeStyle = LASER_COLOR
    ctx.lineWidth = 5
    ctx.stroke(path)
    ctx.shadowBlur = 0
    ctx.strokeStyle = '#ffd6d6'
    ctx.lineWidth = 1.6
    ctx.stroke(path)
  }
  if (o.dot) {
    ctx.globalAlpha = 1
    const [x, y] = o.dot
    ctx.shadowColor = LASER_COLOR
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.arc(x, y, 5, 0, Math.PI * 2)
    ctx.fillStyle = LASER_COLOR
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fillStyle = '#ffe3e3'
    ctx.fill()
  }
  ctx.restore()
}
