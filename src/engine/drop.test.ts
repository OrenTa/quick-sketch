import { describe, expect, it } from 'vitest'
import { clusterTouching, planDrop, segmentDropDistance, type DropItem } from './drop'
import type { Segment } from './physics'

const seg = (ax: number, ay: number, bx: number, by: number, thick = 0): Segment => ({ ax, ay, bx, by, thick })

/** Square outline (hollow), like a rectangle shape. */
function box(id: string, x: number, y: number, w: number, h: number, thick = 1): DropItem {
  return {
    id,
    segs: [seg(x, y, x + w, y, thick), seg(x + w, y, x + w, y + h, thick), seg(x + w, y + h, x, y + h, thick), seg(x, y + h, x, y, thick)],
  }
}

/** Circle outline as a polygon. */
function circle(id: string, cx: number, cy: number, r: number, thick = 1): DropItem {
  const n = 48
  const segs: Segment[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const b = ((i + 1) / n) * Math.PI * 2
    segs.push(seg(cx + r * Math.cos(a), cy + r * Math.sin(a), cx + r * Math.cos(b), cy + r * Math.sin(b), thick))
  }
  return { id, segs }
}

describe('segmentDropDistance', () => {
  it('a horizontal segment above another falls the gap minus the thickness', () => {
    expect(segmentDropDistance(seg(0, 0, 10, 0, 1), seg(-5, 20, 15, 20, 1))).toBeCloseTo(18)
  })
  it('never touches when there is no horizontal overlap', () => {
    expect(segmentDropDistance(seg(0, 0, 10, 0), seg(20, 50, 30, 50))).toBe(Infinity)
  })
  it('is 0 when already touching or crossing, Infinity when the other is above', () => {
    expect(segmentDropDistance(seg(0, 0, 10, 10), seg(0, 10, 10, 0))).toBe(0)
    expect(segmentDropDistance(seg(0, 50, 10, 50), seg(0, 0, 10, 0))).toBe(Infinity)
  })
  it('a slanted segment lands on its lowest point', () => {
    // From (0,0) to (10,10) over a floor at y = 30: the low end touches after 20.
    expect(segmentDropDistance(seg(0, 0, 10, 10), seg(-100, 30, 100, 30))).toBeCloseTo(20)
  })
})

describe('planDrop', () => {
  it('a circle above a box lands on the box top, and the box lands on the floor', () => {
    const plan = planDrop([box('box', 0, 100, 100, 50), circle('ball', 50, 0, 20)], [], 400, 0.5)
    const boxDy = plan.get('box')!
    const ballDy = plan.get('ball')!
    expect(boxDy).toBeCloseTo(400 - 151, 1) // bottom edge (150 + thickness 1) on the floor
    // Ball bottom (20 + 1) rests on the box top (100 − 1) after the box moved.
    expect(20 + 1 + ballDy).toBeCloseTo(100 - 1 + boxDy, 0)
  })

  it('a small item inside a hollow rectangle falls to its bottom edge', () => {
    const plan = planDrop([box('cup', 0, 300, 100, 100), box('bead', 40, 310, 10, 10)], [], 400, 0.5)
    expect(plan.get('cup')).toBeCloseTo(0, 5) // already on the floor (bottom 401 > 400)
    expect(320 + 1 + plan.get('bead')!).toBeCloseTo(400 - 1, 0)
  })

  it('items side by side fall independently; fixed items act as ground', () => {
    const ground = seg(-1000, 200, 1000, 200, 0)
    const plan = planDrop([box('a', 0, 0, 10, 10, 0), box('b', 50, 100, 10, 10, 0)], [ground], 1000, 0.5)
    expect(plan.get('a')).toBeCloseTo(190)
    expect(plan.get('b')).toBeCloseTo(90)
  })

  it('touching items fall together as one piece', () => {
    const body = { id: 'body', segs: [seg(50, 0, 50, 40, 1)] }
    const leg = { id: 'leg', segs: [seg(50, 40, 40, 60, 1)] }
    expect(clusterTouching([body, leg, box('far', 500, 0, 10, 10)], 0.5).length).toBe(2)
    const plan = planDrop([body, leg], [], 300, 0.5)
    expect(plan.get('body')).toBeCloseTo(plan.get('leg')!)
    expect(60 + 1 + plan.get('leg')!).toBeCloseTo(300, 0)
  })

  it('a tall item to the side does not get stuck on an item that is still falling', () => {
    // 'low' starts lower but sits under 'wide'; 'wide' must end up resting on 'low' after it lands.
    const plan = planDrop([box('wide', 0, 0, 200, 10, 0), box('low', 50, 50, 20, 20, 0)], [], 500, 0.5)
    expect(70 + plan.get('low')!).toBeCloseTo(500)
    expect(10 + plan.get('wide')!).toBeCloseTo(50 + plan.get('low')!)
  })
})
