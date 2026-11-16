/**
 * The paddle game's pure math: a paddle slides along the bottom of the view, a ball flies at a
 * constant speed, bounces off the view's left / right / top edges and off the paddle, and pops
 * the first drawn item it touches (bouncing away from it).
 *
 * Positions are world units; sizes and speeds given in screen px are divided by the zoom by the caller.
 */

import type { Segment } from './physics'

export const PADDLE_W_PX = 130
export const PADDLE_H_PX = 12
export const PADDLE_BALL_R_PX = 9
/** Ball speed at the start of a ball; it speeds up a little with every pop, up to the max. */
export const PADDLE_SPEED_PX = 520
export const PADDLE_MAX_SPEED_PX = 900
export const PADDLE_SPEEDUP = 1.03
/** Arrow keys move the paddle this fast (px/s). */
export const PADDLE_KEY_SPEED_PX = 900
export const PADDLE_LIVES = 3
/** Hitting the paddle at its very end sends the ball off at this angle from straight up. */
export const MAX_PADDLE_ANGLE = (62 * Math.PI) / 180

export interface PaddleBall {
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

/** Velocity after bouncing off the paddle: the further from its middle, the steeper sideways. Always upward. */
export function paddleBounce(ballX: number, paddleX: number, halfW: number, speed: number): [number, number] {
  const t = Math.max(-1, Math.min(1, (ballX - paddleX) / halfW))
  const a = t * MAX_PADDLE_ANGLE
  return [speed * Math.sin(a), -speed * Math.cos(a)]
}

/** Reflect a velocity off a surface with unit normal (nx, ny) — only if it is moving into it. */
export function reflect(vx: number, vy: number, nx: number, ny: number): [number, number] {
  const d = vx * nx + vy * ny
  if (d >= 0) return [vx, vy]
  return [vx - 2 * d * nx, vy - 2 * d * ny]
}

/**
 * Unit normal pointing from the nearest point of `segs` toward (x, y): the direction to bounce
 * away from an outline. Null when there are no segments or the point sits exactly on one.
 */
export function awayFrom(segs: readonly Segment[], x: number, y: number): [number, number] | null {
  let best = Infinity
  let bx = 0
  let by = 0
  for (const s of segs) {
    const dx = s.bx - s.ax
    const dy = s.by - s.ay
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / len2)) : 0
    const px = s.ax + t * dx
    const py = s.ay + t * dy
    const d2 = (x - px) ** 2 + (y - py) ** 2
    if (d2 < best) {
      best = d2
      bx = px
      by = py
    }
  }
  const d = Math.sqrt(best)
  if (!Number.isFinite(d) || d < 1e-9) return null
  return [(x - bx) / d, (y - by) / d]
}

export interface PaddleWorld {
  minX: number
  maxX: number
  minY: number
  /** Paddle center x, top y, half width. */
  paddleX: number
  paddleY: number
  halfW: number
}

export type PaddleStep<T> =
  | { kind: 'fly' }
  | { kind: 'paddle' }
  | { kind: 'wall' }
  | { kind: 'hit'; target: T }

/**
 * Move the ball by dt in small sub-steps (so it can't tunnel through thin lines), bouncing off
 * the walls and the paddle. Stops at the first drawn item `hit` reports and returns it — the
 * caller pops it and turns the ball around. Returns what happened last.
 */
export function stepPaddleBall<T>(
  b: PaddleBall,
  dt: number,
  w: PaddleWorld,
  hit: (x: number, y: number, r: number) => T | null,
): PaddleStep<T> {
  const dist = Math.hypot(b.vx, b.vy) * dt
  const n = Math.max(1, Math.ceil(dist / (b.r * 0.5)))
  const h = dt / n
  let result: PaddleStep<T> = { kind: 'fly' }
  for (let i = 0; i < n; i++) {
    b.x += b.vx * h
    b.y += b.vy * h
    if (b.x - b.r < w.minX && b.vx < 0) {
      b.x = w.minX + b.r
      b.vx = -b.vx
      result = { kind: 'wall' }
    } else if (b.x + b.r > w.maxX && b.vx > 0) {
      b.x = w.maxX - b.r
      b.vx = -b.vx
      result = { kind: 'wall' }
    }
    if (b.y - b.r < w.minY && b.vy < 0) {
      b.y = w.minY + b.r
      b.vy = -b.vy
      result = { kind: 'wall' }
    }
    // The paddle: only when coming down onto its top.
    if (b.vy > 0 && b.y + b.r >= w.paddleY && b.y < w.paddleY + b.r && Math.abs(b.x - w.paddleX) <= w.halfW + b.r) {
      b.y = w.paddleY - b.r
      ;[b.vx, b.vy] = paddleBounce(b.x, w.paddleX, w.halfW, Math.hypot(b.vx, b.vy))
      return { kind: 'paddle' }
    }
    const target = hit(b.x, b.y, b.r)
    if (target !== null) return { kind: 'hit', target }
  }
  return result
}

/** Keep the paddle inside the view. */
export function clampPaddle(x: number, halfW: number, minX: number, maxX: number): number {
  return Math.max(minX + halfW, Math.min(maxX - halfW, x))
}
