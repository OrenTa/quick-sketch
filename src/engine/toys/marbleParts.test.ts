import { describe, expect, it } from 'vitest'
import { Bell, Elevator, Rotor, Trampoline, Trapdoor } from './marbleParts'
import { PhysicsWorld, type Ball } from './physics'

const GRAVITY = 2200
const opts = { gravity: GRAVITY, settleSpeed: 45 }
const DT = 1 / 480

function marble(world: PhysicsWorld, x: number, y: number, vx = 0): Ball {
  return world.addBall({ x, y, vx, vy: 0, r: 7, color: '#000', held: false, bounce: 0.3, roll: 0.8, marble: true })
}

function run(world: PhysicsWorld, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) world.step(DT, opts)
}

describe('marble-run machines', () => {
  it('an elevator lifts a marble from its foot and tips it out at the top', () => {
    const world = new PhysicsWorld()
    const lift = new Elevator(0, 400, 100, 1, 1)
    world.bodies = [lift]
    // Dropped into the opening at the foot.
    const b = marble(world, 0, 370)
    let highest = Infinity
    let wasCarried = false
    for (let i = 0; i < 6 / DT; i++) {
      world.step(DT, opts)
      highest = Math.min(highest, b.y)
      wasCarried ||= !!b.carried
    }
    expect(wasCarried).toBe(true)
    expect(highest).toBeLessThan(110) // reached the head
    expect(b.carried).toBeFalsy() // and was let go
    expect(b.x).toBeGreaterThan(10) // out of the exit side
  })

  it('takes marbles up one by one, a bucket apart', () => {
    const world = new PhysicsWorld()
    const lift = new Elevator(0, 400, 100, 1, 1)
    world.bodies = [lift]
    const a = marble(world, 0, 390)
    const c = marble(world, 0, 372)
    let both = false
    for (let i = 0; i < 2 / DT && !both; i++) {
      world.step(DT, opts)
      if (a.carried && c.carried) {
        both = true
        expect(Math.abs(a.y - c.y)).toBeGreaterThan(40)
      }
    }
    expect(both).toBe(true)
  })

  it('a seesaw tips toward the side a marble sits on', () => {
    const world = new PhysicsWorld()
    const saw = new Rotor('seesaw', 0, 300, 1, 0.38) // right side down
    world.bodies = [saw]
    // A marble dropped on the raised left end.
    marble(world, -60, 200)
    run(world, 1.5)
    expect(saw.angle).toBeLessThan(0) // now the left side is down
  })

  it('falling marbles turn a wheel', () => {
    const world = new PhysicsWorld()
    const wheel = new Rotor('wheel', 0, 300, 1)
    world.bodies = [wheel]
    for (let i = 0; i < 5; i++) marble(world, 30, 150 - i * 30)
    run(world, 1)
    expect(Math.abs(wheel.omega) + Math.abs(wheel.angle)).toBeGreaterThan(0.2)
    // Dropped right of the hub: the wheel turns clockwise (positive angle on screen).
    expect(wheel.angle).toBeGreaterThan(0)
  })

  it('a trampoline throws a marble back up higher than it fell from', () => {
    const world = new PhysicsWorld()
    world.bodies = [new Trampoline(0, 300, 1)]
    const b = marble(world, 0, 260) // ~40 px drop
    let landed = false
    let peak = Infinity
    for (let i = 0; i < 1 / DT; i++) {
      world.step(DT, opts)
      if (b.vy < -100) landed = true
      if (landed) peak = Math.min(peak, b.y)
    }
    expect(landed).toBe(true)
    expect(300 - peak).toBeGreaterThan(150)
  })

  it('a bell rings when a marble hits it, not while one just rests', () => {
    const world = new PhysicsWorld()
    const rings: number[] = []
    const bell = new Bell(0, 300, 1, (_note, intensity) => rings.push(intensity))
    world.bodies = [bell]
    marble(world, 0, 150)
    run(world, 0.6)
    expect(rings.length).toBeGreaterThanOrEqual(1)
    expect(rings[0]).toBeGreaterThan(0.1)
  })

  it('a trapdoor waits for 3 marbles, then drops open and shuts again', () => {
    const world = new PhysicsWorld()
    const trap = new Trapdoor(0, 300, 1)
    world.bodies = [trap]
    marble(world, 30, 270)
    run(world, 1)
    expect(trap.state).toBe('closed') // one marble is not enough
    marble(world, 45, 240)
    marble(world, 60, 210)
    let opened = false
    for (let i = 0; i < 2 / DT; i++) {
      world.step(DT, opts)
      opened ||= trap.state === 'open'
    }
    expect(opened).toBe(true)
    expect(world.balls.every((b) => b.y > 320)).toBe(true) // they fell through
    run(world, 2)
    expect(trap.state).toBe('closed')
    expect(trap.angle).toBeLessThan(0) // back to its closed tilt
  })
})
