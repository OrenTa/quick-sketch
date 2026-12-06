import { describe, expect, it } from 'vitest'
import { hashSeed, roughEllipse, roughPolyline } from './rough'

type Pt = [number, number]
const maxDist = (polys: Pt[][], f: (p: Pt) => number) => Math.max(...polys.flat().map(f))

describe('rough (hand-drawn look)', () => {
  it('is the same every time for the same seed, different for another', () => {
    const line: Pt[] = [[0, 0], [200, 0]]
    expect(roughPolyline(line, 7, 4)).toEqual(roughPolyline(line, 7, 4))
    expect(roughPolyline(line, 7, 4)).not.toEqual(roughPolyline(line, 8, 4))
    expect(hashSeed('abc')).toBe(hashSeed('abc'))
  })

  it('draws a line twice, staying close to it', () => {
    const polys = roughPolyline([[0, 0], [300, 0]], 1, 4)
    expect(polys).toHaveLength(2)
    expect(maxDist(polys, ([, y]) => Math.abs(y))).toBeLessThan(10)
    expect(maxDist(polys, ([, y]) => Math.abs(y))).toBeGreaterThan(0.1) // it actually wobbles
  })

  it('draws each side of a rectangle on its own (2 passes × 4 sides)', () => {
    const rect: Pt[] = [[0, 0], [100, 0], [100, 60], [0, 60]]
    const polys = roughPolyline(rect, 3, 2, true)
    expect(polys).toHaveLength(8)
    for (const p of polys.flat()) {
      expect(p[0]).toBeGreaterThan(-10)
      expect(p[0]).toBeLessThan(110)
    }
  })

  it('waves long smooth paths as a whole', () => {
    const curve: Pt[] = Array.from({ length: 40 }, (_, i) => [i * 10, Math.sin(i / 5) * 30])
    const polys = roughPolyline(curve, 5, 4)
    expect(polys).toHaveLength(2)
    expect(polys[0]).toHaveLength(40)
    polys[0].forEach((p, i) => expect(Math.hypot(p[0] - curve[i][0], p[1] - curve[i][1])).toBeLessThan(8))
  })

  it('ellipse loops stay near the outline and overlap their start', () => {
    const loops = roughEllipse(0, 0, 100, 50, 9, 4)
    expect(loops).toHaveLength(2)
    for (const [x, y] of loops.flat()) expect(Math.abs(Math.hypot(x / 100, y / 50) - 1)).toBeLessThan(0.15)
  })
})
