import { describe, expect, it } from 'vitest'
import { CLEAR_DURATION, CLEAR_EFFECTS, pickEffect, poseAt } from './clearFx'

const sc = { k: 1, view: { minX: 0, minY: 0, maxX: 1200, maxY: 800 } }
const items = [
  { cx: 600, cy: 400, a: 0.0, b: 0.3 }, // dead center
  { cx: 50, cy: 60, a: 0.99, b: 0.9 },
  { cx: 1100, cy: 700, a: 0.5, b: 0.1 },
  { cx: 300, cy: 500, a: 0.77, b: 0.6 },
]

describe('clear effects', () => {
  for (const fx of CLEAR_EFFECTS) {
    it(`${fx}: starts untouched`, () => {
      for (const it of items) {
        const p = poseAt(fx, it, 0, sc)
        expect(p.alpha).toBe(1)
        expect(Math.abs(p.dx) + Math.abs(p.dy)).toBeLessThan(1e-6)
      }
    })

    it(`${fx}: everything is gone (invisible or off screen) by the end`, () => {
      for (const it of items) {
        const p = poseAt(fx, it, CLEAR_DURATION[fx], sc)
        const x = it.cx + p.dx
        const y = it.cy + p.dy
        const off = x < -100 || x > 1300 || y < -100 || y > 900
        expect(p.alpha < 0.02 || p.scale < 0.05 || off).toBe(true)
      }
    })
  }

  it('never repeats the previous effect', () => {
    for (const last of CLEAR_EFFECTS) for (let i = 0; i < 20; i++) expect(pickEffect(last)).not.toBe(last)
  })

  it('stays the same size on screen at any zoom', () => {
    const a = poseAt('rain', items[0], 1, { ...sc, k: 1 })
    const b = poseAt('rain', items[0], 1, { ...sc, k: 0.5 })
    expect(b.dy).toBeCloseTo(a.dy / 2)
  })
})
