import { describe, expect, it } from 'vitest'
import { MAX_ZOOM, MIN_ZOOM, fitRect, screenToWorld, visibleWorldRect, worldToScreen, zoomAt } from './camera'

describe('camera', () => {
  const cam = { x: 120, y: -40, zoom: 2.5 }

  it('round-trips screen ↔ world', () => {
    const [wx, wy] = screenToWorld(cam, 300, 200)
    const [sx, sy] = worldToScreen(cam, wx, wy)
    expect(sx).toBeCloseTo(300)
    expect(sy).toBeCloseTo(200)
  })

  it('zoomAt keeps the point under the cursor fixed', () => {
    const before = screenToWorld(cam, 400, 300)
    const next = zoomAt(cam, 400, 300, 5)
    const after = screenToWorld(next, 400, 300)
    expect(after[0]).toBeCloseTo(before[0])
    expect(after[1]).toBeCloseTo(before[1])
  })

  it('clamps zoom to the allowed range', () => {
    expect(zoomAt(cam, 0, 0, 1000).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(cam, 0, 0, 0.0001).zoom).toBe(MIN_ZOOM)
  })

  it('fitRect centers content and never zooms past 100%', () => {
    const rect = { minX: 0, minY: 0, maxX: 100, maxY: 50 }
    const fitted = fitRect(rect, 1000, 800, 48)
    expect(fitted.zoom).toBe(1)
    const [cx, cy] = worldToScreen(fitted, 50, 25)
    expect(cx).toBeCloseTo(500)
    expect(cy).toBeCloseTo(400)
  })

  it('fitRect zooms out so large content fits inside the padding', () => {
    const rect = { minX: -2000, minY: -500, maxX: 2000, maxY: 500 }
    const fitted = fitRect(rect, 1000, 800, 50)
    const view = visibleWorldRect(fitted, 1000, 800)
    expect(view.minX).toBeLessThanOrEqual(rect.minX)
    expect(view.maxX).toBeGreaterThanOrEqual(rect.maxX)
  })
})
