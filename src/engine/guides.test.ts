import { describe, expect, it } from 'vitest'
import { snapMove } from './guides'

const r = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY })

describe('snapMove', () => {
  it('does nothing when far from everything', () => {
    const s = snapMove(r(0, 0, 10, 10), [r(100, 100, 120, 120)], 5)
    expect(s).toEqual({ dx: 0, dy: 0, guides: [] })
  })

  it('glues left edges and reports a vertical guide spanning both', () => {
    const s = snapMove(r(103, 0, 119, 10), [r(100, 50, 150, 80)], 5)
    expect(s.dx).toBe(-3)
    expect(s.dy).toBe(0)
    expect(s.guides).toEqual([{ axis: 'x', pos: 100, from: 0, to: 80 }])
  })

  it('glues centers on both axes independently', () => {
    const s = snapMove(r(0, 0, 20, 20), [r(-4, -4, 24, 24), r(200, 202, 240, 222)], 5)
    // center (10,10) vs target center (10,10): already aligned; x edges at 0/20 vs -4/24 are 4 away but center wins (0)
    expect(s.dx).toBe(0)
    expect(s.dy).toBe(0)
    expect(s.guides.length).toBeGreaterThan(0)
  })

  it('picks the closest candidate', () => {
    const s = snapMove(r(0, 0, 10, 10), [r(3, 100, 40, 120), r(-1, 100, 40, 120)], 5)
    expect(s.dx).toBe(-1)
  })

  it('respects the threshold', () => {
    expect(snapMove(r(0, 0, 10, 10), [r(13, 100, 60, 120)], 2).dx).toBe(0)
  })
})
