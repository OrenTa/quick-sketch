import { describe, expect, it } from 'vitest'
import { SCALE, instrumentFor, itemLength, noteIndex } from './music'
import type { ShapeItem, StrokeItem } from '../types'

describe('musical lines', () => {
  it('has a 3-octave pentatonic scale, low to high', () => {
    expect(SCALE).toHaveLength(16)
    expect(SCALE[0]).toBeCloseTo(130.81, 1)
    expect(SCALE[15]).toBeCloseTo(1046.5, 0)
    for (let i = 1; i < SCALE.length; i++) expect(SCALE[i]).toBeGreaterThan(SCALE[i - 1])
  })

  it('plays longer things lower', () => {
    expect(noteIndex(10)).toBe(15)
    expect(noteIndex(40)).toBe(15)
    expect(noteIndex(5000)).toBe(0)
    expect(noteIndex(100)).toBeGreaterThan(noteIndex(400))
  })

  it('measures lines and strokes by length, boxes by size', () => {
    const line: ShapeItem = { id: 'a', type: 'shape', shape: 'line', color: '#000000', size: 4, x1: 0, y1: 0, x2: 30, y2: 40 }
    expect(itemLength(line)).toBe(50)
    expect(itemLength({ ...line, shape: 'rect' })).toBe(70)
    const stroke: StrokeItem = { id: 'b', type: 'stroke', color: '#000000', size: 4, points: [[0, 0, 0], [10, 0, 1], [10, 10, 2]] }
    expect(itemLength(stroke)).toBe(20)
  })

  it('picks an instrument from the color', () => {
    expect(instrumentFor('#1e1e1e')).toBe('marimba')
    expect(instrumentFor('#868e96')).toBe('marimba')
    expect(instrumentFor('#e03131')).toBe('bell')
    expect(instrumentFor('#f08c00')).toBe('bell')
    expect(instrumentFor('#e64980')).toBe('bell')
    expect(instrumentFor('#2f9e44')).toBe('pluck')
    expect(instrumentFor('#1971c2')).toBe('glass')
    expect(instrumentFor('#7048e8')).toBe('glass')
    expect(instrumentFor('rainbow')).toBe('marimba')
  })
})
