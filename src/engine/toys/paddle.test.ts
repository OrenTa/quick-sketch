import { describe, expect, it } from 'vitest'
import { MAX_PADDLE_ANGLE, awayFrom, clampPaddle, paddleBounce, reflect, stepPaddleBall, type PaddleBall } from './paddle'

const world = { minX: 0, maxX: 400, minY: 0, paddleX: 200, paddleY: 500, halfW: 50 }

describe('paddle game math', () => {
  it('bounces straight up from the middle of the paddle and steeper sideways near its ends', () => {
    const [vx, vy] = paddleBounce(200, 200, 50, 100)
    expect(vx).toBeCloseTo(0)
    expect(vy).toBeCloseTo(-100)
    const [rx, ry] = paddleBounce(250, 200, 50, 100)
    expect(Math.atan2(rx, -ry)).toBeCloseTo(MAX_PADDLE_ANGLE)
    const [lx] = paddleBounce(160, 200, 50, 100)
    expect(lx).toBeLessThan(0)
    // Keeps the speed, and past the end it is clamped.
    const [ex, ey] = paddleBounce(999, 200, 50, 100)
    expect(Math.hypot(ex, ey)).toBeCloseTo(100)
    expect(ey).toBeLessThan(0)
  })

  it('reflects only when moving into the surface', () => {
    expect(reflect(3, 4, 0, -1)).toEqual([3, -4])
    expect(reflect(3, -4, 0, -1)).toEqual([3, -4])
  })

  it('finds the direction away from the nearest outline point', () => {
    const segs = [{ ax: 0, ay: 0, bx: 100, by: 0, thick: 0 }]
    const [nx, ny] = awayFrom(segs, 50, -10)!
    expect(nx).toBeCloseTo(0)
    expect(ny).toBeCloseTo(-1)
    const [ex, ey] = awayFrom(segs, 110, 0)!
    expect(ex).toBeCloseTo(1)
    expect(ey).toBeCloseTo(0)
    expect(awayFrom([], 0, 0)).toBeNull()
  })

  it('bounces off the walls and the top', () => {
    const b: PaddleBall = { x: 395, y: 100, vx: 200, vy: 0, r: 8 }
    expect(stepPaddleBall(b, 0.05, world, () => null).kind).toBe('wall')
    expect(b.vx).toBeLessThan(0)
    const t: PaddleBall = { x: 100, y: 10, vx: 0, vy: -200, r: 8 }
    stepPaddleBall(t, 0.05, world, () => null)
    expect(t.vy).toBeGreaterThan(0)
  })

  it('bounces up off the paddle but falls past it when missed', () => {
    const hitB: PaddleBall = { x: 210, y: 480, vx: 0, vy: 300, r: 8 }
    expect(stepPaddleBall(hitB, 0.1, world, () => null).kind).toBe('paddle')
    expect(hitB.vy).toBeLessThan(0)
    expect(hitB.vx).toBeGreaterThan(0) // right of center → goes right
    const miss: PaddleBall = { x: 50, y: 480, vx: 0, vy: 300, r: 8 }
    stepPaddleBall(miss, 0.2, world, () => null)
    expect(miss.y).toBeGreaterThan(500)
  })

  it('stops at the first item it touches, without tunneling through thin lines', () => {
    // A thin horizontal line at y = 200; a fast ball crossing it in one frame.
    const b: PaddleBall = { x: 100, y: 300, vx: 0, vy: -3000, r: 8 }
    const res = stepPaddleBall(b, 0.05, world, (_x, y, r) => (Math.abs(y - 200) <= r ? 'line' : null))
    expect(res).toEqual({ kind: 'hit', target: 'line' })
    expect(Math.abs(b.y - 200)).toBeLessThanOrEqual(8)
  })

  it('keeps the paddle on screen', () => {
    expect(clampPaddle(-50, 50, 0, 400)).toBe(50)
    expect(clampPaddle(999, 50, 0, 400)).toBe(350)
    expect(clampPaddle(200, 50, 0, 400)).toBe(200)
  })
})
