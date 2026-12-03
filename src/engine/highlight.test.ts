import { describe, expect, it } from 'vitest'
import { canFill } from './fill'
import { highlightWidth } from './strokePath'
import { itemColliders } from './toys/physics'
import type { StrokeItem } from './types'

// A closed circle: fillable and solid when drawn with the pen.
const loop: StrokeItem = {
  id: 'a',
  type: 'stroke',
  color: '#ffd43b',
  size: 4,
  points: Array.from({ length: 41 }, (_, i): [number, number, number] => {
    const a = (i / 40) * Math.PI * 2
    return [100 + 50 * Math.cos(a), 100 + 50 * Math.sin(a), i * 10]
  }),
}

describe('highlighter', () => {
  it('maps toolbar brush sizes to wide marker widths', () => {
    expect([2, 4, 8, 12, 16, 24].map(highlightWidth)).toEqual([16, 20, 28, 36, 44, 60])
  })

  it('pen strokes stay fillable and solid', () => {
    expect(canFill(loop)).toBe(true)
    expect(itemColliders(loop).length).toBeGreaterThan(0)
  })

  it('highlights are not fillable and balls pass through them', () => {
    const mark = { ...loop, size: 20, highlight: true }
    expect(canFill(mark)).toBe(false)
    expect(itemColliders(mark)).toEqual([])
  })
})
