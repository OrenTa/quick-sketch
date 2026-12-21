import { describe, expect, it } from 'vitest'
import { clampOpacity, cropImage, uncropImage } from './imageCrop'
import type { ImageItem } from './types'

const img: ImageItem = { id: 'a', type: 'image', color: '#000', assetId: 'x', x: 100, y: 100, width: 200, height: 100 }

describe('cropImage', () => {
  it('keeps the overlap and remembers the visible part', () => {
    const c = cropImage(img, { minX: 150, minY: 0, maxX: 400, maxY: 150 })!
    expect([c.x, c.y, c.width, c.height]).toEqual([150, 100, 150, 50])
    expect(c.crop).toEqual({ x: 0.25, y: 0, w: 0.75, h: 0.5 })
  })
  it('crops again inside an earlier crop', () => {
    const once = cropImage(img, { minX: 200, minY: 100, maxX: 300, maxY: 200 })! // right half
    const twice = cropImage(once, { minX: 250, minY: 100, maxX: 300, maxY: 200 })! // right half of that
    expect(twice.crop!.x).toBeCloseTo(0.75)
    expect(twice.crop!.w).toBeCloseTo(0.25)
  })
  it('returns null when the area misses the picture', () => {
    expect(cropImage(img, { minX: 0, minY: 0, maxX: 50, maxY: 50 })).toBeNull()
  })
  it('works on a scaled picture and undoes back to the full picture', () => {
    const c = cropImage(img, { minX: 120, minY: 130, maxX: 180, maxY: 170 })!
    const full = uncropImage(c)
    expect(full.crop).toBeUndefined()
    expect(full.x).toBeCloseTo(100)
    expect(full.y).toBeCloseTo(100)
    expect(full.width).toBeCloseTo(200)
    expect(full.height).toBeCloseTo(100)
  })
  it('clamps opacity', () => {
    expect(clampOpacity(0)).toBe(0.05)
    expect(clampOpacity(2)).toBe(1)
  })
})
