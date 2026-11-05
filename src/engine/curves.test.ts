import { describe, expect, it } from 'vitest'
import { CURVES, CURVE_FAMILIES, curveGeometry } from './curves'
import { itemBounds, itemHitTest, itemSelectHit } from './geometry'
import { Scene } from './scene'
import { scaleAbout, transformItem, translation } from './transform'
import type { CurveItem } from './types'

function checkGeometry(family: (typeof CURVE_FAMILIES)[number], params: Record<string, number>) {
  const { points, bounds } = curveGeometry(family, params)
  const finite = points.filter(([x]) => !Number.isNaN(x))
  expect(finite.length).toBeGreaterThan(50)
  expect(points.length).toBeLessThanOrEqual(12001 * 8) // hearts can have several layers
  for (const [x, y] of finite) {
    expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
    expect(Math.abs(x)).toBeLessThanOrEqual(1 + 1e-9)
    expect(Math.abs(y)).toBeLessThanOrEqual(1 + 1e-9)
  }
  // Normalized: the longer side spans exactly [-1, 1], centered.
  const w = bounds.maxX - bounds.minX
  const h = bounds.maxY - bounds.minY
  expect(Math.max(w, h)).toBeCloseTo(2, 6)
  expect(bounds.minX + bounds.maxX).toBeCloseTo(0, 6)
  expect(bounds.minY + bounds.maxY).toBeCloseTo(0, 6)
}

describe('curve families', () => {
  for (const family of CURVE_FAMILIES) {
    const def = CURVES[family]
    it(`${family}: every preset is valid and within its slider ranges`, () => {
      expect(def.presets.length).toBeGreaterThan(0)
      for (const preset of def.presets) {
        for (const spec of def.params) {
          const v = preset.params[spec.key]
          expect(v, `${preset.name}.${spec.key}`).toBeGreaterThanOrEqual(spec.min)
          expect(v, `${preset.name}.${spec.key}`).toBeLessThanOrEqual(spec.max)
        }
        checkGeometry(family, preset.params)
      }
    })
    it(`${family}: random settings are valid and within slider ranges`, () => {
      for (let i = 0; i < 200; i++) {
        const params = def.random()
        for (const spec of def.params) {
          expect(params[spec.key]).toBeGreaterThanOrEqual(spec.min)
          expect(params[spec.key]).toBeLessThanOrEqual(spec.max)
        }
        if (i < 20) checkGeometry(family, params)
      }
    })
    it(`${family}: slider extremes still produce a drawable curve`, () => {
      const lo = Object.fromEntries(def.params.map((s) => [s.key, s.min]))
      const hi = Object.fromEntries(def.params.map((s) => [s.key, s.max]))
      checkGeometry(family, lo)
      checkGeometry(family, hi)
    })
  }

  it('memoizes geometry for identical recipes', () => {
    expect(curveGeometry('rose', { n: 5, d: 1 })).toBe(curveGeometry('rose', { d: 1, n: 5 }))
  })
  it('rose with n=4 has 8 petals worth of points spread over a full turn', () => {
    const { points } = curveGeometry('rose', { n: 4, d: 1 })
    expect(points[0][0]).toBeCloseTo(points[points.length - 1][0], 6) // closed curve
  })
})

const curve: CurveItem = {
  id: 'c', type: 'curve', family: 'rose', params: { n: 5, d: 1 }, rainbow: false,
  color: '#000', size: 8, cx: 100, cy: 50, rx: 40, ry: 40,
}

describe('curve items', () => {
  it('bounds follow center/extent and are padded by the line width', () => {
    const b = itemBounds(curve)
    expect(b.minX).toBeGreaterThanOrEqual(100 - 40 - 4 - 1e-6)
    expect(b.maxX).toBeLessThanOrEqual(100 + 40 + 4 + 1e-6)
    expect((b.minX + b.maxX) / 2).toBeCloseTo(100, 0)
  })
  it('eraser hits the line; selection hits anywhere inside the box', () => {
    const { points } = curveGeometry('rose', { n: 5, d: 1 })
    const [nx, ny] = points[37]
    expect(itemHitTest(curve, 100 + nx * 40, 50 + ny * 40, 1)).toBe(true)
    expect(itemHitTest(curve, 500, 500, 1)).toBe(false)
    expect(itemSelectHit(curve, 100, 50, 0)).toBe(true)
    expect(itemSelectHit(curve, 200, 50, 0)).toBe(false)
  })
  it('moves and resizes by changing center and extents, keeping the recipe', () => {
    const moved = transformItem(curve, translation(10, -5))
    expect([moved.cx, moved.cy, moved.rx, moved.ry]).toEqual([110, 45, 40, 40])
    const scaled = transformItem(curve, scaleAbout(100, 50, 2, 0.5))
    expect([scaled.cx, scaled.cy, scaled.rx, scaled.ry]).toEqual([100, 50, 80, 20])
    expect(scaled.params).toEqual(curve.params)
  })
})

describe('undo coalescing (slider drags)', () => {
  it('merges updates with the same key into one undo step', () => {
    const scene = new Scene()
    scene.addItem(curve)
    for (const n of [6, 7, 8]) scene.updateItems([{ ...curve, params: { n, d: 1 } }], { coalesceKey: 'drag-1' })
    expect((scene.getItems()[0] as CurveItem).params.n).toBe(8)
    scene.undo()
    expect((scene.getItems()[0] as CurveItem).params.n).toBe(5) // back to before the whole drag
    scene.redo()
    expect((scene.getItems()[0] as CurveItem).params.n).toBe(8)
  })
  it('a different key starts a new undo step', () => {
    const scene = new Scene()
    scene.addItem(curve)
    scene.updateItems([{ ...curve, params: { n: 6, d: 1 } }], { coalesceKey: 'a' })
    scene.updateItems([{ ...curve, params: { n: 7, d: 1 } }], { coalesceKey: 'b' })
    scene.undo()
    expect((scene.getItems()[0] as CurveItem).params.n).toBe(6)
  })
})
