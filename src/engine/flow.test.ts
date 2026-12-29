import { describe, expect, it } from 'vitest'
import {
  attachedConnectorIds,
  bestSide,
  lockToAxis,
  nearestSide,
  nodeHeightForLines,
  pointAlong,
  rerouteConnector,
  routeElbow,
  sidePoint,
  simplify,
  wrapText,
  type Pt,
} from './flow'
import { itemBounds, itemHitTest, itemSelectHit } from './geometry'
import { transformItem, translation } from './transform'
import type { ConnectorItem, NodeItem, Side } from './types'

const node = (id: string, x: number, y: number, w = 100, h = 60): NodeItem => ({
  id, type: 'node', shape: 'process', color: '#000', size: 8, x, y, width: w, height: h, text: '',
})
const conn = (from: ConnectorItem['from'], to: ConnectorItem['to'], routing: 'elbow' | 'straight' = 'elbow'): ConnectorItem => ({
  id: 'c', type: 'connector', color: '#000', size: 8, from, to, routing, points: [], label: '', labelWidth: 0, labelHeight: 0,
})

/** Every segment is horizontal or vertical. */
function orthogonal(pts: Pt[]): boolean {
  return pts.slice(1).every((p, i) => Math.abs(p[0] - pts[i][0]) < 1e-9 || Math.abs(p[1] - pts[i][1]) < 1e-9)
}

describe('connection points', () => {
  const n = node('a', 0, 0)
  it('sits at the middle of each edge', () => {
    expect(sidePoint(n, 'top')).toEqual([50, 0])
    expect(sidePoint(n, 'right')).toEqual([100, 30])
    expect(sidePoint(n, 'bottom')).toEqual([50, 60])
    expect(sidePoint(n, 'left')).toEqual([0, 30])
  })
  it('nearest side follows the pointer', () => {
    expect(nearestSide(n, 140, 30)).toBe('right')
    expect(nearestSide(n, 50, -40)).toBe('top')
    expect(nearestSide(n, -5, 35)).toBe('left')
  })
})

describe('elbow routing', () => {
  const cases: [Pt, Side | null, Pt, Side | null][] = [
    [[100, 30], 'right', [300, 200], 'left'],
    [[100, 30], 'right', [300, 200], 'top'],
    [[50, 60], 'bottom', [400, 300], 'top'],
    [[50, 60], 'bottom', [-200, 250], 'right'],
    [[100, 30], 'right', [-50, -80], 'bottom'],
    [[100, 30], 'right', [260, 140], null],
  ]
  for (const [a, as, b, bs] of cases) {
    it(`${as} → ${bs ?? 'free point'} is all right angles and starts/ends exactly on the points`, () => {
      const pts = routeElbow(a, as, b, bs)
      expect(orthogonal(pts)).toBe(true)
      expect(pts[0]).toEqual(a)
      expect(pts[pts.length - 1]).toEqual(b)
    })
  }
  it('goes around when both ends are on the same side', () => {
    expect(routeElbow([100, 30], 'right', [300, 200], 'right')).toEqual([[100, 30], [320, 30], [320, 200], [300, 200]])
    expect(routeElbow([50, 0], 'top', [400, -90], 'top')).toEqual([[50, 0], [50, -110], [400, -110], [400, -90]])
  })
  it('leaves a box straight out of its side', () => {
    const pts = routeElbow([100, 30], 'right', [300, 200], 'left')
    expect(pts[1][1]).toBe(30) // first move is horizontal…
    expect(pts[1][0]).toBeGreaterThan(100) // …to the right
    const last = pts[pts.length - 2]
    expect(last[1]).toBe(200) // arrives horizontally into the left side
    expect(last[0]).toBeLessThan(300)
  })
  it('aligned boxes give a single straight segment', () => {
    expect(routeElbow([100, 30], 'right', [300, 30], 'left')).toEqual([[100, 30], [300, 30]])
  })
  it('simplify drops duplicate and collinear points', () => {
    expect(simplify([[0, 0], [0, 0], [5, 0], [10, 0], [10, 5]])).toEqual([[0, 0], [10, 0], [10, 5]])
  })
})

describe('connectors', () => {
  const a = node('a', 0, 0)
  const b = node('b', 300, 200)
  const lookup = (id: string) => ({ a, b })[id as 'a' | 'b']

  it('re-route to wherever the boxes are now', () => {
    const c = rerouteConnector(conn({ nodeId: 'a', side: 'right' }, { nodeId: 'b', side: 'left' }), lookup)
    expect(c.points[0]).toEqual([100, 30])
    expect(c.points[c.points.length - 1]).toEqual([300, 230])
    const moved = { ...b, x: 500 }
    const c2 = rerouteConnector(c, (id) => (id === 'b' ? moved : a))
    expect(c2.points[c2.points.length - 1]).toEqual([500, 230])
  })
  it('straight routing is a single segment', () => {
    const c = rerouteConnector(conn({ nodeId: 'a', side: 'right' }, { x: 400, y: 400 }, 'straight'), lookup)
    expect(c.points).toEqual([[100, 30], [400, 400]])
  })
  it('finds arrows attached to boxes', () => {
    const c1 = { ...conn({ nodeId: 'a', side: 'right' }, { nodeId: 'b', side: 'left' }), id: 'c1' }
    const c2 = { ...conn({ x: 0, y: 0 }, { nodeId: 'b', side: 'top' }), id: 'c2' }
    const c3 = { ...conn({ x: 0, y: 0 }, { x: 5, y: 5 }), id: 'c3' }
    expect(attachedConnectorIds([a, b, c1, c2, c3], new Set(['a']))).toEqual(['c1'])
    expect(attachedConnectorIds([a, b, c1, c2, c3], new Set(['b']))).toEqual(['c1', 'c2'])
  })
  it('hit test follows the line; bounds include the arrowhead', () => {
    const c = rerouteConnector(conn({ nodeId: 'a', side: 'right' }, { nodeId: 'b', side: 'left' }), lookup)
    const [p, q] = c.points
    expect(itemHitTest(c, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 1)).toBe(true)
    expect(itemSelectHit(c, 0, 300, 1)).toBe(false)
    expect(itemBounds(c).maxX).toBeGreaterThanOrEqual(300)
  })
  it('moving an arrow on its own moves only its free ends', () => {
    const c = conn({ nodeId: 'a', side: 'right' }, { x: 400, y: 400 })
    const moved = transformItem(c, translation(10, 20))
    expect(moved.from).toEqual({ nodeId: 'a', side: 'right' })
    expect(moved.to).toEqual({ x: 410, y: 420 })
  })
  it('label sits halfway along the route', () => {
    expect(pointAlong([[0, 0], [100, 0], [100, 100]], 0.5)).toEqual([100, 0])
    expect(pointAlong([[0, 0], [0, 50]], 0.5)).toEqual([0, 25])
  })
})

describe('box text', () => {
  const measure = (s: string) => s.length * 10 // 10 units per character
  it('wraps words to the width', () => {
    expect(wrapText('check the order status', 100, measure)).toEqual(['check the', 'order', 'status'])
  })
  it('keeps explicit new lines and breaks over-long words', () => {
    expect(wrapText('a\nb', 100, measure)).toEqual(['a', 'b'])
    expect(wrapText('abcdefghijklmno', 50, measure)).toEqual(['abcde', 'fghij', 'klmno'])
  })
  it('diamonds need more height for the same text', () => {
    expect(nodeHeightForLines('decision', 2, 18, 1.25)).toBeGreaterThan(nodeHeightForLines('process', 2, 18, 1.25))
  })
  it('boxes are selected anywhere inside', () => {
    expect(itemSelectHit(node('n', 0, 0), 50, 30, 0)).toBe(true)
  })
})

describe('attach side for a dropped arrow', () => {
  const n = node('n', 0, 0, 160, 80) // sides: top (80,0) right (160,40) bottom (80,80) left (0,40)
  it('dropped in the middle: the side toward the arrow\'s origin', () => {
    expect(bestSide(n, [80, 40], [80, -300])).toBe('top')
    expect(bestSide(n, [80, 40], [80, 400])).toBe('bottom')
    expect(bestSide(n, [80, 40], [-300, 40])).toBe('left')
  })
  it('dropped near a side: that side, unless it faces away from the origin', () => {
    expect(bestSide(n, [40, 40], [0, 400])).toBe('left') // loop-back from below-left enters on the left
    expect(bestSide(n, [80, 70], [-300, 40])).toBe('left') // bottom would face away from an origin on the left… at its level
  })
})

describe('straight-line drag lock', () => {
  it('locks to the side’s axis', () => {
    expect(lockToAxis([100, 30], 'right', [260, 95])).toEqual([260, 30]) // horizontal out of a right dot
    expect(lockToAxis([50, 60], 'bottom', [120, 300])).toEqual([50, 300]) // vertical out of a bottom dot
  })
  it('a free end locks to whichever axis is closer', () => {
    expect(lockToAxis([0, 0], null, [100, 20])).toEqual([100, 0])
    expect(lockToAxis([0, 0], null, [20, 100])).toEqual([0, 100])
  })
  it('a box dropped on the locked line is connected by a straight arrow', () => {
    const src = node('s', 0, 0, 160, 80) // right dot at (160, 40)
    const end = lockToAxis([160, 40], 'right', [400, 75]) // user drifted 35px down
    const dropped = node('d', end[0] - 80, end[1] - 40, 160, 80)
    const c = rerouteConnector(conn({ nodeId: 's', side: 'right' }, { nodeId: 'd', side: 'left' }), (id) => (id === 's' ? src : dropped))
    expect(c.points).toEqual([[160, 40], [320, 40]])
  })
})
