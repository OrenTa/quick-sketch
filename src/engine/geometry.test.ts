import { describe, expect, it } from 'vitest'
import { constrainShapeEnd, itemBounds, itemHitTest, unionRects } from './geometry'
import type { ShapeItem, StrokeItem, TextItem } from './types'

const line: StrokeItem = { id: 'l', type: 'stroke', color: '#000', size: 4, points: [[0, 0, 0], [100, 0, 10]] }
const dot: StrokeItem = { id: 'd', type: 'stroke', color: '#000', size: 4, points: [[50, 50, 0]] }
const shape = (kind: ShapeItem['shape']): ShapeItem => ({
  id: kind, type: 'shape', shape: kind, color: '#000', size: 2, x1: 0, y1: 0, x2: 100, y2: 60,
})
const label: TextItem = { id: 't', type: 'text', color: '#000', x: 10, y: 10, text: 'hi', fontSize: 24, width: 40, height: 30 }

describe('itemHitTest', () => {
  it('strokes: hits near a segment and misses beyond reach', () => {
    expect(itemHitTest(line, 50, 5, 4)).toBe(true) // reach = 2 + 4 = 6
    expect(itemHitTest(line, 50, 7, 4)).toBe(false)
    expect(itemHitTest(line, 105, 0, 4)).toBe(true)
    expect(itemHitTest(line, 107, 0, 4)).toBe(false)
  })
  it('strokes: single-point dots', () => {
    expect(itemHitTest(dot, 53, 50, 2)).toBe(true)
    expect(itemHitTest(dot, 60, 50, 2)).toBe(false)
  })
  it('rectangles are hit on their outline, not their interior', () => {
    const r = shape('rect')
    expect(itemHitTest(r, 50, 1, 2)).toBe(true) // top edge
    expect(itemHitTest(r, 99, 30, 2)).toBe(true) // right edge
    expect(itemHitTest(r, 50, 30, 2)).toBe(false) // center
  })
  it('ellipses are hit on their outline, not their interior', () => {
    const e = shape('ellipse') // center (50, 30), rx 50, ry 30
    expect(itemHitTest(e, 50, 0, 2)).toBe(true)
    expect(itemHitTest(e, 0, 30, 2)).toBe(true)
    expect(itemHitTest(e, 50, 30, 2)).toBe(false)
    expect(itemHitTest(e, 2, 2, 2)).toBe(false) // bounding-box corner is outside the ellipse
  })
  it('lines and arrows are hit along their length', () => {
    expect(itemHitTest(shape('line'), 50, 30, 1)).toBe(true)
    expect(itemHitTest(shape('arrow'), 50, 30, 1)).toBe(true)
    expect(itemHitTest(shape('line'), 50, 0, 1)).toBe(false)
  })
  it('text is hit anywhere in its box', () => {
    expect(itemHitTest(label, 30, 25, 0)).toBe(true)
    expect(itemHitTest(label, 60, 25, 0)).toBe(false)
    expect(itemHitTest(label, 55, 25, 6)).toBe(true)
  })
})

describe('bounds', () => {
  it('pads stroke bounds by size and unions rects', () => {
    expect(itemBounds(line)).toEqual({ minX: -4, minY: -4, maxX: 104, maxY: 4 })
    expect(unionRects([itemBounds(line), itemBounds(dot)])).toEqual({ minX: -4, minY: -4, maxX: 104, maxY: 54 })
    expect(unionRects([])).toBeNull()
  })
  it('text bounds are its box; reversed rect drags still produce valid bounds', () => {
    expect(itemBounds(label)).toEqual({ minX: 10, minY: 10, maxX: 50, maxY: 40 })
    const reversed: ShapeItem = { ...shape('rect'), x1: 100, y1: 60, x2: 0, y2: 0 }
    expect(itemBounds(reversed)).toEqual({ minX: -2, minY: -2, maxX: 102, maxY: 62 })
  })
})

describe('constrainShapeEnd (Shift)', () => {
  it('snaps lines to 45° increments', () => {
    const [x, y] = constrainShapeEnd('line', 0, 0, 100, 10)
    expect(y).toBeCloseTo(0)
    expect(x).toBeCloseTo(Math.hypot(100, 10))
    const [dx, dy] = constrainShapeEnd('arrow', 0, 0, 50, 45)
    expect(dx).toBeCloseTo(dy)
  })
  it('makes rectangles/ellipses square in the drag direction', () => {
    expect(constrainShapeEnd('rect', 0, 0, 100, 40)).toEqual([100, 100])
    expect(constrainShapeEnd('ellipse', 0, 0, -30, 80)).toEqual([-80, 80])
  })
})
