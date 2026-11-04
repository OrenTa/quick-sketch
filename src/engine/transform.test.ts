import { describe, expect, it } from 'vitest'
import { applyAffine, isIdentity, scaleAbout, transformItem, translation, IDENTITY } from './transform'
import type { ShapeItem, StrokeItem, TextItem } from './types'

describe('transform', () => {
  it('scaleAbout keeps the anchor fixed', () => {
    const m = scaleAbout(10, 20, 3, 0.5)
    expect(applyAffine(m, 10, 20)).toEqual([10, 20])
    expect(applyAffine(m, 20, 40)).toEqual([40, 30])
  })

  it('identity detection', () => {
    expect(isIdentity(IDENTITY)).toBe(true)
    expect(isIdentity(translation(0, 1))).toBe(false)
  })

  it('translates strokes, keeping timestamps and width', () => {
    const s: StrokeItem = { id: 's', type: 'stroke', color: '#000', size: 8, points: [[0, 0, 0], [10, 5, 16]] }
    const out = transformItem(s, translation(5, -5))
    expect(out.points).toEqual([[5, -5, 0], [15, 0, 16]])
    expect(out.size).toBe(8)
    expect(s.points[0]).toEqual([0, 0, 0]) // original untouched
  })

  it('scales shape endpoints but not line width', () => {
    const r: ShapeItem = { id: 'r', type: 'shape', shape: 'rect', color: '#000', size: 4, x1: 0, y1: 0, x2: 10, y2: 10 }
    const out = transformItem(r, scaleAbout(0, 0, 2, 3))
    expect([out.x1, out.y1, out.x2, out.y2]).toEqual([0, 0, 20, 30])
    expect(out.size).toBe(4)
  })

  it('scales text font size and box by the vertical factor', () => {
    const t: TextItem = { id: 't', type: 'text', color: '#000', x: 10, y: 10, text: 'hi', fontSize: 20, width: 30, height: 25 }
    const out = transformItem(t, scaleAbout(0, 0, 2, 2))
    expect(out).toMatchObject({ x: 20, y: 20, fontSize: 40, width: 60, height: 50 })
  })
})
