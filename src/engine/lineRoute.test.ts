import { describe, expect, it } from 'vitest'
import { rerouteConnector } from './flow'
import { itemHitTest, itemBounds } from './geometry'
import { bowCurve, connectorCurve, perpendicularCurve, shapeLinePoints } from './lineRoute'
import { surfaceNormal } from './snap'
import type { ConnectorItem, NodeItem, ShapeItem } from './types'

const line = (route?: ShapeItem['route']): ShapeItem => ({
  id: 'l',
  type: 'shape',
  shape: 'line',
  color: '#000',
  size: 4,
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 0,
  ...(route ? { route } : {}),
})

describe('line routes', () => {
  it('straight is just the two ends', () => {
    expect(shapeLinePoints(line())).toEqual([
      [0, 0],
      [100, 0],
    ])
  })

  it('curve keeps both ends and bows up by 20% of the length', () => {
    const pts = bowCurve([0, 0], [100, 0])
    expect(pts[0]).toEqual([0, 0])
    expect(pts[pts.length - 1][0]).toBeCloseTo(100)
    const mid = pts[Math.floor(pts.length / 2)]
    expect(mid[0]).toBeCloseTo(50)
    expect(mid[1]).toBeCloseTo(-20)
  })

  it('elbow is right-angled between the ends', () => {
    const pts = shapeLinePoints({ ...line('elbow'), y2: 60 })
    expect(pts[0]).toEqual([0, 0])
    expect(pts[pts.length - 1]).toEqual([100, 60])
    for (let i = 1; i < pts.length; i++) {
      const axis = pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1]
      expect(axis).toBe(true)
    }
  })

  it('hit test and bounds follow the curve', () => {
    const curved = line('curve')
    expect(itemHitTest(curved, 50, -20, 3)).toBe(true)
    expect(itemHitTest(curved, 50, 0, 3)).toBe(false)
    expect(itemBounds(curved).minY).toBeLessThan(-18)
  })

  it('connector curve leaves boxes straight out of their sides', () => {
    const pts = connectorCurve([0, 0], 'right', [200, 100], 'left')
    expect(pts[1][1]).toBeCloseTo(0, 0)
    expect(pts[1][0]).toBeGreaterThan(0)
    expect(pts[pts.length - 2][0]).toBeLessThan(200)
  })

  it('a curved connector re-routes as a curve', () => {
    const box = (id: string, x: number): NodeItem => ({ id, type: 'node', shape: 'process', color: '#000', x, y: 0, width: 100, height: 50, text: '', size: 4 })
    const a = box('a', 0)
    const b = box('b', 300)
    const conn: ConnectorItem = {
      id: 'c', type: 'connector', color: '#000', size: 4, routing: 'curve', points: [], label: '', labelWidth: 0, labelHeight: 0,
      from: { nodeId: 'a', side: 'right' }, to: { nodeId: 'b', side: 'left' },
    }
    const out = rerouteConnector(conn, (id) => (id === 'a' ? a : id === 'b' ? b : undefined))
    expect(out.points.length).toBeGreaterThan(10)
    expect(out.points[0]).toEqual([100, 25])
    expect(out.points[out.points.length - 1][0]).toBeCloseTo(300)
  })

  it('surface normal points out of a box side, toward the other end', () => {
    const rect: ShapeItem = { id: 'r', type: 'shape', shape: 'rect', color: '#000', size: 4, x1: 0, y1: 0, x2: 100, y2: 50 }
    expect(surfaceNormal([rect], [50, 0], [50, -200], 1)).toEqual([expect.closeTo(0), -1])
    expect(surfaceNormal([rect], [100, 25], [300, 300], 1)).toEqual([1, expect.closeTo(0)])
    expect(surfaceNormal([rect], [400, 400], [0, 0], 1)).toEqual(null)
    // Far side of a box: still points outward, so the line wraps round instead of crossing the box.
    expect(surfaceNormal([rect], [100, 25], [-300, 25], 1)).toEqual([1, expect.closeTo(0)])
  })

  it('a curve between two surfaces leaves and arrives perpendicular', () => {
    // From a box's right side (normal →) to another box's top (normal ↑): leaves going right, arrives going down.
    const pts = perpendicularCurve([0, 0], [1, 0], [200, 200], [0, -1])
    const [s0, s1] = [pts[0], pts[1]]
    expect(Math.abs(s1[1] - s0[1])).toBeLessThan(Math.abs(s1[0] - s0[0]) * 0.2)
    const [e0, e1] = [pts[pts.length - 2], pts[pts.length - 1]]
    expect(Math.abs(e1[0] - e0[0])).toBeLessThan(Math.abs(e1[1] - e0[1]) * 0.2)
    expect(e1[1] - e0[1]).toBeGreaterThan(0) // coming down into the top side
  })

  it('a curved line uses its stored end normals; broken lines enter at right angles', () => {
    const base = { ...line('curve'), x2: 200, y2: 200, startNormal: [1, 0] as [number, number], endNormal: [0, -1] as [number, number] }
    const pts = shapeLinePoints(base)
    expect(pts[pts.length - 1][1] - pts[pts.length - 2][1]).toBeGreaterThan(0)
    const elbow = shapeLinePoints({ ...base, route: 'elbow' })
    const [p, q] = [elbow[elbow.length - 2], elbow[elbow.length - 1]]
    expect(p[0]).toBeCloseTo(q[0]) // last leg vertical, into the top side
    expect(q[1]).toBeGreaterThan(p[1])
  })
})
