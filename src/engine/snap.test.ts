import { describe, expect, it } from 'vitest'
import { snapPoint } from './snap'
import type { NodeItem, SceneItem, ShapeItem } from './types'

const node: NodeItem = { id: 'n', type: 'node', shape: 'process', color: '#000', size: 8, x: 100, y: 100, width: 160, height: 80, text: '' }
const rect: ShapeItem = { id: 'r', type: 'shape', shape: 'rect', color: '#000', size: 8, x1: 300, y1: 100, x2: 400, y2: 200 }
const line: ShapeItem = { id: 'l', type: 'shape', shape: 'line', color: '#000', size: 8, x1: 0, y1: 0, x2: 100, y2: 0 }
const items: SceneItem[] = [node, rect, line]

describe('snapPoint', () => {
  it('snaps to a box side middle (key point) when close', () => {
    const s = snapPoint(items, [183, 104], 12)
    expect(s?.kind).toBe('key')
    expect(s?.point).toEqual([180, 100])
    expect(s?.itemId).toBe('n')
  })

  it('snaps to the nearest point on an edge away from key points', () => {
    const s = snapPoint(items, [130, 95], 12)
    expect(s?.kind).toBe('edge')
    expect(s?.point[0]).toBeCloseTo(130)
    expect(s?.point[1]).toBeCloseTo(100)
  })

  it('snaps onto the end of a line', () => {
    const s = snapPoint(items, [96, 5], 12)
    expect(s?.kind).toBe('key')
    expect(s?.point).toEqual([100, 0])
  })

  it('returns null when nothing is in reach', () => {
    expect(snapPoint(items, [600, 600], 12)).toBeNull()
  })

  it('ignores excluded items', () => {
    expect(snapPoint(items, [183, 104], 12, new Set(['n']))).toBeNull()
  })

  it('snaps to ellipse quadrant points', () => {
    const e: ShapeItem = { ...rect, id: 'e', shape: 'ellipse' }
    const s = snapPoint([e], [350, 96], 12)
    expect(s?.kind).toBe('key')
    expect(s?.point).toEqual([350, 100])
  })
})
