import { describe, expect, it } from 'vitest'
import { axisFromAnchor, snapCorner, snapMove, snapResize } from './guides'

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

describe('snapResize (drawing / resizing glue)', () => {
  // Drawing from corner (0, 0) toward +x/+y, no stroke padding: t is the extent on each axis.
  const grow = (pad = 0) => ({ x: axisFromAnchor(0, 1, pad), y: axisFromAnchor(0, 1, pad) })

  it('does nothing when far from everything', () => {
    const s = snapResize(grow(), 50, 50, [r(500, 500, 520, 530)], 5)
    expect(s).toEqual({ tx: 50, ty: 50, guides: [], sizes: [] })
  })

  it('sticks the dragged edge onto another item\'s edge and shows a guide', () => {
    const s = snapResize(grow(), 97, 50, [r(100, 200, 140, 260)], 5)
    expect(s.tx).toBe(100)
    expect(s.ty).toBe(50)
    expect(s.guides).toEqual([{ axis: 'x', pos: 100, from: 0, to: 260 }])
  })

  it('matches another item\'s width when no edge is close', () => {
    // other is 60 wide, far to the right: width 58 → 60
    const s = snapResize(grow(), 58, 30, [r(300, 0, 360, 200)], 5)
    expect(s.tx).toBe(60)
    expect(s.sizes).toEqual([
      { axis: 'x', rect: r(0, 0, 60, 30) },
      { axis: 'x', rect: r(300, 0, 360, 200) },
    ])
  })

  it('accounts for padding outside the corners (stroke width)', () => {
    // bounds reach 4 past the corner: the corner stops 4 short of the target edge
    const s = snapResize(grow(4), 93, 50, [r(100, 200, 140, 260)], 5)
    expect(s.tx).toBe(96)
  })

  it('works when drawn toward -x (left)', () => {
    const m = { x: axisFromAnchor(200, -1, 0), y: axisFromAnchor(0, 1, 0) }
    // left edge at 200 - t; target edge at 100 → t = 100
    const s = snapResize(m, 98, 40, [r(100, 300, 120, 340)], 5)
    expect(s.tx).toBe(100)
  })

  it('lines up the center too', () => {
    // other center x = 50; our center is t/2 → t = 100 (center 48.5 at t=97 is 1.5 away; edge 97 vs 40/60 is far)
    const s = snapResize(grow(), 97, 10, [r(40, 300, 60, 320)], 5)
    expect(s.tx).toBe(100)
  })

  it('uniform: the closest snap of either axis wins, both stay equal', () => {
    const s = snapResize(grow(), 50, 50, [r(52, 500, 80, 520), r(900, 49, 930, 80)], 5, { uniform: true })
    expect(s.tx).toBe(49)
    expect(s.ty).toBe(49)
    expect(s.guides.every((g) => g.axis === 'y')).toBe(true)
  })

  it('resize: scale motion lands the far edge exactly', () => {
    // selection 0..100 scaled about 0; edges: lo = 0, hi = 100 s
    const m = { x: { lo: [0, 0] as [number, number], hi: [0, 100] as [number, number] }, y: { lo: [0, 0] as [number, number], hi: [0, 50] as [number, number] } }
    const s = snapResize(m, 1.48, 1, [r(150, 400, 170, 420)], 5, { tMin: 0.05 })
    expect(s.tx).toBeCloseTo(1.5)
  })

  it('never snaps to an inverted or empty size', () => {
    const s = snapResize(grow(), 2, 2, [r(-1, -1, 0, 0)], 5)
    expect(s.tx).toBeGreaterThan(0)
    expect(s.ty).toBeGreaterThan(0)
  })

  it('resize: ignores the anchored edge creeping toward a nearby line (no huge jump)', () => {
    // A stroked box resized from its far corner: its anchored left edge moves only 1 unit per unit
    // of scale (the stroke), its right edge 200. A line 3 units left of the anchored edge must not
    // be reached by scaling ×4.
    const m = { x: { lo: [-1, 1] as [number, number], hi: [-1, 201] as [number, number] }, y: { lo: [0, 0] as [number, number], hi: [0, 100] as [number, number] } }
    const s = snapResize(m, 1.1, 1.1, [r(3, 500, 3, 600)], 5, { tMin: 0.05 })
    expect(s.tx).toBe(1.1)
  })
})

describe('page grid', () => {
  const grid = { step: 24, reach: 12 }
  const grow = { x: axisFromAnchor(24, 1, 0), y: axisFromAnchor(24, 1, 0) }

  it('puts the first corner on the nearest dot', () => {
    expect(snapCorner(29, 44, [], 6, grid)).toEqual({ point: [24, 48], aligned: false, guides: [] })
  })

  it('lines the first corner up with another rect before the grid, per axis', () => {
    const s = snapCorner(103, 29, [r(100, 200, 150, 260)], 6, grid)
    expect(s.point).toEqual([100, 24])
    expect(s.aligned).toBe(true)
    expect(s.guides).toEqual([{ axis: 'x', pos: 100, from: 24, to: 260 }])
  })

  it('leaves the corner alone when no dot is in reach (zoomed in)', () => {
    expect(snapCorner(34, 25, [], 1, { step: 24, reach: 3 }).point).toEqual([34, 24])
  })

  it('puts the final corner on a dot, also when dragging left', () => {
    const s = snapResize(grow, 50, 90, [], 6, { grid })
    expect([s.tx, s.ty, s.guides, s.sizes]).toEqual([48, 96, [], []])
    const left = { x: axisFromAnchor(100, -1, 0), y: axisFromAnchor(24, 1, 0) }
    expect(snapResize(left, 55, 48, [], 6, { grid }).tx).toBe(52) // corner at 48
  })

  it('prefers another rect over the grid for the final corner', () => {
    const s = snapResize(grow, 79, 50, [r(100, 300, 400, 700)], 6, { grid })
    expect([s.tx, s.ty]).toEqual([76, 48])
  })

  it('keeps squares square on the grid', () => {
    const s = snapResize(grow, 50, 50, [], 6, { uniform: true, grid })
    expect([s.tx, s.ty]).toEqual([48, 48])
  })

  it('never collapses a small rect onto its first corner', () => {
    expect(snapResize(grow, 5, 50, [], 6, { grid }).tx).toBe(5)
  })
})
