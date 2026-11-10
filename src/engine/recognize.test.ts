import { describe, expect, it } from 'vitest'
import { polygonSamples, recognizeShape } from './recognize'

type Pt = [number, number]

/** Deterministic wobble so tests are stable. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296 - 0.5
  }
}

function wobble(pts: Pt[], amount: number, seed = 1): Pt[] {
  const r = rng(seed)
  return pts.map(([x, y]) => [x + r() * amount, y + r() * amount])
}

function polyline(corners: Pt[], perEdge = 20): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < corners.length - 1; i++) {
    const [ax, ay] = corners[i]
    const [bx, by] = corners[i + 1]
    for (let s = 0; s < perEdge; s++) out.push([ax + ((bx - ax) * s) / perEdge, ay + ((by - ay) * s) / perEdge])
  }
  out.push(corners[corners.length - 1])
  return out
}

function ellipse(cx: number, cy: number, rx: number, ry: number, n = 60, sweep = 1): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2 * sweep
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt
  })
}

describe('recognizeShape', () => {
  it('straightens a wobbly line', () => {
    const r = recognizeShape(wobble(polyline([[0, 0], [200, 40]]), 4))
    expect(r?.kind).toBe('line')
  })

  it('cleans up a rectangle with a small gap at the end', () => {
    const r = recognizeShape(wobble(polyline([[0, 0], [200, 0], [200, 120], [0, 120], [8, 6]]), 5))
    expect(r?.kind).toBe('rect')
    if (r?.kind === 'rect') {
      expect(r.x1).toBeCloseTo(0, -1)
      expect(r.x2).toBeCloseTo(200, -1)
      expect(r.y2).toBeCloseTo(120, -1)
    }
  })

  it('recognizes a rectangle started mid-edge', () => {
    const r = recognizeShape(wobble(polyline([[100, 0], [200, 0], [200, 120], [0, 120], [0, 0], [95, 0]]), 4))
    expect(r?.kind).toBe('rect')
  })

  it('recognizes circles and ellipses, including a small overlap', () => {
    expect(recognizeShape(wobble(ellipse(0, 0, 100, 100), 5))?.kind).toBe('ellipse')
    expect(recognizeShape(wobble(ellipse(0, 0, 150, 60, 60, 1.08), 4))?.kind).toBe('ellipse')
  })

  it('recognizes a triangle and a diamond as polygons', () => {
    const tri = recognizeShape(wobble(polyline([[0, 100], [60, 0], [120, 100], [0, 100]]), 4))
    expect(tri?.kind).toBe('polygon')
    if (tri?.kind === 'polygon') expect(tri.points).toHaveLength(3)
    const diamond = recognizeShape(wobble(polyline([[60, 0], [120, 60], [60, 120], [0, 60], [60, 0]]), 4))
    expect(diamond?.kind).toBe('polygon')
    if (diamond?.kind === 'polygon') expect(diamond.points).toHaveLength(4)
  })

  it('recognizes a one-stroke arrow and which way it points', () => {
    // Shaft left→right, then the head: up-left wing, back to the tip, down-left wing.
    const r = recognizeShape(wobble(polyline([[0, 0], [200, 0], [175, -20], [200, 0], [175, 20]]), 2))
    expect(r?.kind).toBe('arrow')
    if (r?.kind === 'arrow') {
      expect(r.b[0]).toBeGreaterThan(190)
      expect(r.a[0]).toBeLessThan(10)
      expect(r.double).toBe(false)
    }
  })

  it('leaves scribbles, squiggles and spirals freehand', () => {
    const squiggle: Pt[] = Array.from({ length: 80 }, (_, i) => [i * 4, Math.sin(i / 5) * 40])
    expect(recognizeShape(squiggle)).toBeNull()
    const spiral: Pt[] = Array.from({ length: 120 }, (_, i) => {
      const a = i / 10
      return [Math.cos(a) * a * 10, Math.sin(a) * a * 10]
    })
    expect(recognizeShape(spiral)).toBeNull()
    const star = polyline([[50, 0], [61, 35], [98, 35], [68, 57], [79, 91], [50, 70], [21, 91], [32, 57], [2, 35], [39, 35], [50, 0]], 8)
    expect(recognizeShape(star)?.kind).not.toBe('ellipse')
    expect(recognizeShape([[0, 0], [1, 1]])).toBeNull()
  })

  it('polygonSamples walks every edge and closes the loop', () => {
    const s = polygonSamples([[0, 0], [10, 0], [10, 10]], 5)
    expect(s[0].slice(0, 2)).toEqual([0, 0])
    expect(s[s.length - 1].slice(0, 2)).toEqual([0, 0])
    expect(s.length).toBeGreaterThan(6)
  })
})
