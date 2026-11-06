import { describe, expect, it } from 'vitest'
import { canFill, fillContains, fillTargetAt, isClosedStroke } from './fill'
import type { NodeItem, ShapeItem, StrokeItem } from './types'

const rect = (id: string, x1: number, y1: number, x2: number, y2: number): ShapeItem => ({ id, type: 'shape', shape: 'rect', color: '#000', size: 4, x1, y1, x2, y2 })
const ellipse = (id: string, x1: number, y1: number, x2: number, y2: number): ShapeItem => ({ ...rect(id, x1, y1, x2, y2), shape: 'ellipse' })

function stroke(id: string, closed: boolean): StrokeItem {
  const points: [number, number, number][] = []
  const turns = closed ? 1 : 0.6
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2 * turns
    points.push([100 + 50 * Math.cos(a), 100 + 50 * Math.sin(a), 0])
  }
  return { id, type: 'stroke', color: '#000', size: 4, points }
}

describe('fill', () => {
  it('knows what can be filled', () => {
    expect(canFill(rect('r', 0, 0, 10, 10))).toBe(true)
    expect(canFill({ ...rect('l', 0, 0, 10, 10), shape: 'line' })).toBe(false)
    expect(isClosedStroke(stroke('c', true))).toBe(true)
    expect(isClosedStroke(stroke('o', false))).toBe(false)
    expect(canFill(stroke('o', false))).toBe(false)
    // A loop that overshoots its start (crosses itself) counts as closed.
    const over = stroke('x', true)
    over.points = [[60, 60, 0], ...over.points.slice(0, 41), [160, 120, 0], [170, 140, 0]]
    expect(isClosedStroke(over)).toBe(true)
  })

  it('tests inside / outside', () => {
    const e = ellipse('e', 0, 0, 100, 50)
    expect(fillContains(e, 50, 25)).toBe(true)
    expect(fillContains(e, 2, 2)).toBe(false) // corner of the bounding box, outside the ellipse
    const d: NodeItem = { id: 'n', type: 'node', shape: 'decision', color: '#000', size: 8, x: 0, y: 0, width: 100, height: 100, text: '' }
    expect(fillContains(d, 50, 50)).toBe(true)
    expect(fillContains(d, 5, 5)).toBe(false)
    expect(fillContains(stroke('c', true), 100, 100)).toBe(true)
  })

  it('a click fills the smallest shape around it', () => {
    const big = rect('big', 0, 0, 400, 400)
    const small = ellipse('small', 100, 100, 200, 200)
    expect(fillTargetAt([big, small], 150, 150)?.id).toBe('small')
    expect(fillTargetAt([big, small], 20, 20)?.id).toBe('big')
    expect(fillTargetAt([big, small], 500, 500)).toBeNull()
  })
})
