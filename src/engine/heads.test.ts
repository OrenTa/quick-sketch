import { describe, expect, it } from 'vitest'
import { connectorHeads, headParts, lineWithHeads, shapeHeads } from './heads'
import type { ConnectorItem, ShapeItem } from './types'

const shape = (over: Partial<ShapeItem>): ShapeItem => ({ id: 's', type: 'shape', shape: 'line', color: '#000', size: 8, x1: 0, y1: 0, x2: 100, y2: 0, ...over })

describe('line heads', () => {
  it('keeps the classic defaults when no heads are stored', () => {
    expect(shapeHeads(shape({ shape: 'line' }))).toEqual({ start: 'none', end: 'none' })
    expect(shapeHeads(shape({ shape: 'arrow' }))).toEqual({ start: 'none', end: 'arrow' })
    expect(shapeHeads(shape({ shape: 'rect' }))).toEqual({ start: 'none', end: 'none' })
    const conn = { id: 'c', type: 'connector' } as ConnectorItem
    expect(connectorHeads(conn)).toEqual({ start: 'none', end: 'triangle' })
  })

  it('explicit heads win over the defaults', () => {
    expect(shapeHeads(shape({ shape: 'arrow', startHead: 'dot', endHead: 'none' }))).toEqual({ start: 'dot', end: 'none' })
  })

  it('an open arrow head points at the tip and does not shorten the line', () => {
    const parts = lineWithHeads([[0, 0], [100, 0]], 'none', 'arrow', 20)
    expect(parts.line[1]).toEqual([100, 0])
    expect(parts.open).toHaveLength(1)
    expect(parts.open[0][1]).toEqual([100, 0])
    expect(parts.open[0][0][0]).toBeLessThan(100)
  })

  it('a filled head pulls the line end back from the tip', () => {
    const parts = lineWithHeads([[0, 0], [100, 0]], 'none', 'triangle', 20)
    expect(parts.line[1][0]).toBeCloseTo(84)
    expect(parts.filled).toHaveLength(1)
  })

  it('draws heads at both ends, and the start head points backwards', () => {
    const parts = lineWithHeads([[0, 0], [100, 0]], 'bar', 'dot', 20)
    expect(parts.open).toHaveLength(1)
    expect(parts.filled).toHaveLength(1)
    const bar = parts.open[0]
    expect(bar[0][0]).toBeCloseTo(0)
    expect(bar[1][0]).toBeCloseTo(0)
  })

  it('shrinks heads on very short lines so two heads never overlap', () => {
    const parts = lineWithHeads([[0, 0], [10, 0]], 'arrow', 'arrow', 40)
    const xs = parts.open.flat().map((p) => p[0])
    expect(Math.max(...xs.slice(0, 3))).toBeLessThanOrEqual(10.001)
    expect(headParts('none', [0, 0], [1, 0], 10)).toEqual({ open: [], filled: [], inset: 0 })
  })

  it('handles a bent connector (heads follow the first and last segments)', () => {
    const parts = lineWithHeads([[0, 0], [0, 50], [80, 50]], 'none', 'triangle', 16)
    expect(parts.line).toHaveLength(3)
    expect(parts.line[2][1]).toBeCloseTo(50)
    expect(parts.line[2][0]).toBeLessThan(80)
  })
})
