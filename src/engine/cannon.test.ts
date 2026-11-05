import { describe, expect, it } from 'vitest'
import {
  AIM_FULL_PX,
  BOMB_GRAVITY_PX,
  CANNON_BARREL_PX,
  MAX_SPEED_PX,
  MIN_POWER,
  aimAt,
  elevationDegrees,
  launchVelocity,
  muzzle,
  stepBomb,
  trajectory,
  type Bomb,
  type Cannon,
} from './cannon'

const cannon: Cannon = { x: 0, y: 0, angle: -Math.PI / 4, power: 1 }

describe('cannon', () => {
  it('fires from the end of the barrel along the barrel', () => {
    const [mx, my] = muzzle(cannon, 1)
    expect(Math.hypot(mx, my)).toBeCloseTo(CANNON_BARREL_PX)
    const [vx, vy] = launchVelocity(cannon, 1)
    expect(Math.hypot(vx, vy)).toBeCloseTo(MAX_SPEED_PX)
    expect(vx).toBeGreaterThan(0)
    expect(vy).toBeLessThan(0) // upward
    // Zoomed in 2×: same look on screen, so half the world size and speed.
    expect(Math.hypot(...launchVelocity(cannon, 2))).toBeCloseTo(MAX_SPEED_PX / 2)
  })

  it('aims at the pointer, with power from the distance', () => {
    const a = aimAt(cannon, 100, 0, 1)
    expect(a.angle).toBeCloseTo(0)
    expect(a.power).toBeCloseTo(100 / AIM_FULL_PX)
    expect(aimAt(cannon, 0, -5000, 1).power).toBe(1)
    expect(aimAt(cannon, 0.5, 0, 1).power).toBe(cannon.power) // too close: keep the aim
    expect(aimAt(cannon, 2, 0, 1).power).toBe(MIN_POWER)
    expect(elevationDegrees(-Math.PI / 4)).toBe(45)
    expect(elevationDegrees(Math.PI / 2)).toBe(-90)
  })

  it('flies in a parabola that lands at the textbook range', () => {
    const c: Cannon = { ...cannon, power: 0.5 }
    const [vx, vy] = launchVelocity(c, 1)
    const [x0, y0] = muzzle(c, 1)
    const flight = (-2 * vy) / BOMB_GRAVITY_PX // back to launch height
    const path = trajectory(c, 1, flight, flight / 10)
    const last = path[path.length - 1]
    expect(last[0] - x0).toBeCloseTo(vx * flight, 3)
    expect(last[1]).toBeCloseTo(y0, 3)
    const top = Math.min(...path.map((p) => p[1]))
    expect(top).toBeLessThan(y0 - 100)
  })

  it('reports the first thing the bomb touches, even when moving fast', () => {
    // A thin wall at x = 50, the bomb moves 400 units in one step.
    const b: Bomb = { id: 1, x: 0, y: 0, vx: 4000, vy: 0, r: 3 }
    const hit = stepBomb(b, 0.1, 0, (x, _y, r) => (Math.abs(x - 50) <= r ? 'wall' : null))
    expect(hit).toBe('wall')
    expect(Math.abs(b.x - 50)).toBeLessThanOrEqual(3)
    const miss: Bomb = { id: 2, x: 0, y: 0, vx: 100, vy: 0, r: 3 }
    expect(stepBomb(miss, 0.1, 1000, () => null)).toBeNull()
    expect(miss.vy).toBeCloseTo(100) // gravity accelerated it
  })
})
