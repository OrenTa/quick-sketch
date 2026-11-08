import { describe, expect, it } from 'vitest'
import { alignOffsets } from './align'

const a = { minX: 0, minY: 10, maxX: 50, maxY: 40 }
const b = { minX: 100, minY: 0, maxX: 120, maxY: 80 }
const c = { minX: 30, minY: 50, maxX: 200, maxY: 60 }

describe('alignOffsets', () => {
  it('aligns left edges to the leftmost item', () => {
    expect(alignOffsets([a, b, c], 'left')).toEqual([[0, 0], [-100, 0], [-30, 0]])
  })
  it('aligns right edges to the rightmost item', () => {
    expect(alignOffsets([a, b, c], 'right')).toEqual([[150, 0], [80, 0], [0, 0]])
  })
  it('aligns top edges to the topmost item', () => {
    expect(alignOffsets([a, b, c], 'top')).toEqual([[0, -10], [0, 0], [0, -50]])
  })
  it('aligns bottom edges to the lowest item', () => {
    expect(alignOffsets([a, b, c], 'bottom')).toEqual([[0, 40], [0, 0], [0, 20]])
  })
  it('centers horizontally on the group middle (same x)', () => {
    // group spans x 0..200 → center 100
    expect(alignOffsets([a, b, c], 'centerX')).toEqual([[75, 0], [-10, 0], [-15, 0]])
  })
  it('centers vertically on the group middle (same y)', () => {
    // group spans y 0..80 → center 40
    expect(alignOffsets([a, b, c], 'centerY')).toEqual([[0, 15], [0, 0], [0, -15]])
  })
  it('handles empty input', () => {
    expect(alignOffsets([], 'left')).toEqual([])
  })
})
