import { describe, expect, it } from 'vitest'
import {
  AIM_FULL_PX,
  CANNON_FOOT_PX,
  PLANE_HALF_LEN_PX,
  BOMB_GRAVITY_PX,
  CANNON_BARREL_PX,
  MAX_SPEED_PX,
  MIN_POWER,
  aimAt,
  elevationDegrees,
  fallCannon,
  cannonStruck,
  enemyLandingX,
  hitPlane,
  shouldDropBomb,
  stepDiver,
  planeHit,
  stepPlane,
  launchVelocity,
  muzzle,
  stepBomb,
  trajectory,
  type Bomb,
  type Cannon,
  type Plane,
} from './cannon'

const cannon: Cannon = { x: 0, y: 0, angle: -Math.PI / 4, power: 1, falling: false, vy: 0 }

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

  it('drops onto the surface below and stops there', () => {
    const c: Cannon = { ...cannon, x: 0, y: 0, falling: true, vy: 0 }
    const ledgeY = 300 // a thin horizontal line under the cannon
    const solid = (_x: number, y: number, r: number) => Math.abs(y - ledgeY) <= 1 + r
    for (let i = 0; i < 200 && c.falling; i++) fallCannon(c, 1 / 60, 1500, 1, 10000, solid)
    expect(c.falling).toBe(false)
    expect(c.y + CANNON_FOOT_PX).toBeGreaterThanOrEqual(ledgeY - 2)
    expect(c.y + CANNON_FOOT_PX).toBeLessThanOrEqual(ledgeY)
    // Nothing below: lands on the floor instead.
    const d: Cannon = { ...cannon, y: 0, falling: true, vy: 0 }
    for (let i = 0; i < 200 && d.falling; i++) fallCannon(d, 1 / 60, 1500, 1, 500, () => false)
    expect(d.y + CANNON_FOOT_PX).toBeCloseTo(500, 0)
  })

  it('planes fly right, take two hits, then fall nose-down', () => {
    const p: Plane = { id: 1, x: 0, y: 100, baseY: 100, vx: 150, vy: 0, t: 0, phase: 0, angle: 0, damaged: false, down: false, trail: [], diver: false, bombsLeft: 0, aimErr: 0 }
    stepPlane(p, 1, 1500, 10)
    expect(p.x).toBe(150)
    expect(Math.abs(p.y - 100)).toBeLessThanOrEqual(10)
    expect(planeHit(p, p.x + PLANE_HALF_LEN_PX, p.y, 2, 1)).toBe(true)
    expect(planeHit(p, p.x, p.y + 40, 2, 1)).toBe(false)
    // First hit only damages it: it keeps flying and can be hit again.
    expect(hitPlane(p, 120)).toBe(false)
    expect(p.damaged && !p.down).toBe(true)
    expect(planeHit(p, p.x, p.y, 2, 1)).toBe(true)
    // Second hit shoots it down.
    expect(hitPlane(p, 120)).toBe(true)
    expect(p.down).toBe(true)
    expect(planeHit(p, p.x, p.y, 2, 1)).toBe(false) // already going down
    const y0 = p.y
    stepPlane(p, 0.5, 1500, 10)
    expect(p.y).toBeGreaterThan(y0)
    expect(p.angle).toBeGreaterThan(0)
  })

  it('planes fight back: bombers drop to land on the cannon, kamikazes dive at it', () => {
    const c: Cannon = { x: 500, y: 400, angle: 0, power: 0.5, falling: false, vy: 0 }
    const plane = (x: number, vx: number): Plane => ({ id: 2, x, y: 0, baseY: 0, vx, vy: 0, t: 0, phase: 0, angle: 0, damaged: false, down: false, trail: [], diver: false, bombsLeft: 1, aimErr: 0 })
    // Falling 400 at g = 200 takes 2 s, so a plane at 100/s lands its bomb 200 ahead.
    expect(enemyLandingX(plane(0, 100), 400, 200)).toBeCloseTo(200)
    expect(shouldDropBomb(plane(250, 100), c, 200, 1)).toBe(false) // too early
    expect(shouldDropBomb(plane(305, 100), c, 200, 1)).toBe(true) // lands just past the cannon
    expect(shouldDropBomb(plane(695, -100), c, 200, 1)).toBe(true) // works flying left too
    expect(shouldDropBomb({ ...plane(305, 100), bombsLeft: 0 }, c, 200, 1)).toBe(false)
    const d = { ...plane(100, 1), diver: true, bombsLeft: 0 }
    for (let i = 0; i < 200 && !cannonStruck(c, d.x, d.y, 2, 1); i++) stepDiver(d, c.x, c.y, 85, 0.1)
    expect(cannonStruck(c, d.x, d.y, 2, 1)).toBe(true)
    expect(d.angle).toBeGreaterThan(0) // nose pointing down at the cannon
    expect(cannonStruck(c, c.x + 100, c.y, 2, 1)).toBe(false)
  })
})
