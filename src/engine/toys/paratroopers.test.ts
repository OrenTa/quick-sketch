import { describe, expect, it } from 'vitest'
import { FUSE_S, newTrooper, stepTrooper, survivors, trooperHit, type TrooperWorld } from './paratroopers'

const FLOOR = 500
const cannon = { x: 400, y: 480, footY: 500 }

function world(solid: TrooperWorld['solid'] = () => false, target: TrooperWorld['target'] = cannon): TrooperWorld {
  return { px: 1, floorY: FLOOR, solid, target }
}

function run(tr: ReturnType<typeof newTrooper>, w: TrooperWorld, seconds: number): 'boom' | null {
  for (let t = 0; t < seconds; t += 1 / 60) if (stepTrooper(tr, 1 / 60, w) === 'boom') return 'boom'
  return null
}

describe('paratroopers', () => {
  it('float down and land on the ground', () => {
    const tr = newTrooper(1, 100, 100)
    run(tr, world(() => false, null), 3)
    expect(tr.state).toBe('chute')
    run(tr, world(() => false, null), 10)
    expect(tr.state).toBe('walk')
    expect(tr.y).toBe(FLOOR)
  })

  it('land on a drawing on the way down', () => {
    const shelf = (x: number, y: number, r: number) => Math.abs(y - 300) <= r && x > 0 && x < 300
    const tr = newTrooper(1, 100, 100)
    run(tr, world(shelf, null), 8)
    expect(tr.state).toBe('walk')
    expect(tr.y).toBeGreaterThan(295)
    expect(tr.y).toBeLessThan(300)
  })

  it('walk to the cannon, plant a bomb, and it goes off after the fuse', () => {
    const tr = newTrooper(1, 100, FLOOR)
    tr.state = 'walk'
    run(tr, world(), 9)
    expect(tr.state).toBe('walk')
    expect(tr.x).toBeGreaterThan(300)
    expect(run(tr, world(), 1)).toBeNull()
    expect(tr.state).toBe('plant')
    expect(Math.abs(tr.x - cannon.x)).toBeLessThanOrEqual(22)
    expect(run(tr, world(), FUSE_S + 0.1)).toBe('boom')
  })

  it('climb over a wall in the way', () => {
    // A vertical line at x = 200 from y = 440 to the floor.
    const wall = (x: number, y: number, r: number) => Math.abs(x - 200) <= r && y >= 440 - r && y <= FLOOR
    const tr = newTrooper(1, 150, FLOOR)
    tr.state = 'walk'
    run(tr, world(wall), 6)
    expect(tr.x).toBeGreaterThan(205)
  })

  it('wait without a cannon', () => {
    const tr = newTrooper(1, 100, FLOOR)
    tr.state = 'walk'
    run(tr, world(() => false, null), 2)
    expect(tr.x).toBe(100)
  })

  it('are hit by bombs and nearby explosions', () => {
    const tr = newTrooper(1, 100, FLOOR)
    tr.state = 'walk'
    expect(trooperHit(tr, 100, FLOOR - 10, 6, 1)).toBe(true)
    expect(trooperHit(tr, 140, FLOOR - 10, 6, 1)).toBe(false)
    const chute = newTrooper(2, 100, 200)
    expect(trooperHit(chute, 100, 200 - 22 - 22, 6, 1)).toBe(true) // the parachute
    expect(survivors([tr], 120, FLOOR - 10, 1)).toHaveLength(0)
    expect(survivors([tr], 300, FLOOR - 10, 1)).toHaveLength(1)
  })
})
