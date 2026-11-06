import { describe, expect, it } from 'vitest'
import { MAX_BOUNCE, PhysicsWorld, RESTITUTION, itemColliders, type Segment } from './physics'
import type { SceneItem } from '../types'

const G = 2000
const DT = 1 / 480
const floor: Segment = { ax: -1000, ay: 100, bx: 1000, by: 100, thick: 2 }
const opts = (onImpact?: (s: number) => void) => ({ gravity: G, settleSpeed: 40, onImpact: onImpact && ((_: unknown, s: number) => onImpact(s)) })

function run(world: PhysicsWorld, seconds: number, onImpact?: (s: number) => void) {
  for (let t = 0; t < seconds; t += DT) world.step(DT, opts(onImpact))
}

describe('bouncing ball physics', () => {
  it('falls under gravity like d = ½·g·t²', () => {
    const w = new PhysicsWorld()
    const b = w.addBall({ x: 0, y: 0, vx: 0, vy: 0, r: 10, color: 'red', held: false })
    run(w, 0.2)
    expect(b.y).toBeCloseTo(0.5 * G * 0.2 ** 2, -1) // ≈ 40
  })

  it('bounces off a floor, rebounding a bit lower each time, then comes to rest on it', () => {
    const w = new PhysicsWorld()
    w.setColliders([floor])
    const b = w.addBall({ x: 0, y: -200, vx: 0, vy: 0, r: 10, color: 'red', held: false })
    const impacts: number[] = []
    run(w, 6, (s) => impacts.push(s))
    expect(impacts.length).toBeGreaterThan(3)
    // Each bounce is softer: speed after ≈ RESTITUTION × speed before.
    expect(impacts[1] / impacts[0]).toBeCloseTo(RESTITUTION, 1)
    expect(impacts[2]).toBeLessThan(impacts[1])
    // At rest, sitting on the floor (center = floor − thickness − radius).
    expect(b.y).toBeCloseTo(100 - 2 - 10, 0)
    expect(Math.abs(b.vy)).toBeLessThan(5)
  })

  it('uses each ball\'s own bounciness', () => {
    const rebound = (bounce: number) => {
      const w = new PhysicsWorld()
      w.setColliders([floor])
      w.addBall({ x: 0, y: -200, vx: 0, vy: 0, r: 10, color: 'red', held: false, bounce })
      const impacts: number[] = []
      run(w, 6, (s) => impacts.push(s))
      return impacts
    }
    const soft = rebound(0.3)
    const superBall = rebound(0.9)
    expect(soft[1] / soft[0]).toBeCloseTo(0.3, 1)
    expect(superBall[1] / superBall[0]).toBeCloseTo(0.9, 1)
    expect(superBall.length).toBeGreaterThan(soft.length)
    // Out-of-range values are clamped (1 would bounce forever).
    expect(new PhysicsWorld().addBall({ x: 0, y: 0, vx: 0, vy: 0, r: 1, color: 'r', held: false, bounce: 2 }).bounce).toBe(MAX_BOUNCE)
  })

  it('never falls through a thin line', () => {
    const w = new PhysicsWorld()
    w.setColliders([{ ax: -500, ay: 300, bx: 500, by: 300, thick: 0 }])
    const b = w.addBall({ x: 0, y: -1500, vx: 0, vy: 0, r: 8, color: 'red', held: false }) // ~2400 units/s on arrival
    run(w, 3)
    expect(b.y).toBeLessThan(300)
  })

  it('rolls down a slope', () => {
    const w = new PhysicsWorld()
    w.setColliders([{ ax: -400, ay: 0, bx: 400, by: 200, thick: 2 }]) // slopes down to the right
    const b = w.addBall({ x: -200, y: 20, vx: 0, vy: 0, r: 10, color: 'red', held: false })
    run(w, 1)
    expect(b.x).toBeGreaterThan(-150)
    expect(b.angle).toBeGreaterThan(0) // spinning as it rolls
  })

  it('a held ball stays put', () => {
    const w = new PhysicsWorld()
    const b = w.addBall({ x: 5, y: 5, vx: 0, vy: 0, r: 10, color: 'red', held: true })
    run(w, 0.5)
    expect([b.x, b.y]).toEqual([5, 5])
  })

  it('two balls knock into each other and swap motion', () => {
    const w = new PhysicsWorld()
    const a = w.addBall({ x: 0, y: 0, vx: 300, vy: 0, r: 10, color: 'red', held: false })
    const c = w.addBall({ x: 40, y: 0, vx: 0, vy: 0, r: 10, color: 'blue', held: false })
    for (let t = 0; t < 0.2; t += DT) w.step(DT, { gravity: 0, settleSpeed: 1 })
    expect(c.vx).toBeGreaterThan(a.vx)
    expect(c.vx).toBeGreaterThan(200)
  })
})

describe('colliders from drawings', () => {
  const items: SceneItem[] = [
    { id: 's', type: 'stroke', color: '#000', size: 8, points: [[0, 0, 0], [50, 0, 1], [100, 10, 2]] },
    { id: 'r', type: 'shape', shape: 'rect', color: '#000', size: 4, x1: 0, y1: 0, x2: 10, y2: 10 },
    { id: 't', type: 'text', color: '#000', x: 0, y: 0, text: 'hi', fontSize: 20, width: 30, height: 25 },
    { id: 'i', type: 'image', color: '', assetId: 'a', x: 0, y: 0, width: 50, height: 40 },
    { id: 'n', type: 'node', shape: 'decision', color: '#000', size: 8, x: 0, y: 0, width: 100, height: 60, text: '' },
    { id: 'p', type: 'node', shape: 'terminal', color: '#000', size: 8, x: 0, y: 0, width: 100, height: 40, text: '' },
    { id: 'c', type: 'curve', family: 'rose', params: { n: 5, d: 1 }, rainbow: false, color: '#000', size: 8, cx: 0, cy: 0, rx: 50, ry: 50 },
    { id: 'k', type: 'connector', color: '#000', size: 8, from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, routing: 'straight', points: [[0, 0], [10, 0]], label: '', labelWidth: 0, labelHeight: 0 },
  ]
  for (const item of items) {
    it(`${item.type}${'shape' in item ? `/${item.shape}` : ''} becomes solid segments`, () => {
      const segs = itemColliders(item)
      expect(segs.length).toBeGreaterThan(0)
      for (const s of segs) expect([s.ax, s.ay, s.bx, s.by, s.thick].every(Number.isFinite)).toBe(true)
    })
  }
  it('boxes are closed outlines (a ball can land on top of a picture)', () => {
    expect(itemColliders(items[3])).toHaveLength(4)
  })
})
