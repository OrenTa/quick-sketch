import { describe, expect, it } from 'vitest'
import { buildSketchFile, parseSketchFile, serializeSketchFile, sketchFileName, SketchFileError } from './sketchFile'
import type { SceneItem } from '../engine/types'

const items: SceneItem[] = [
  { id: 's', type: 'stroke', color: '#000', size: 8, points: [[1, 2, 0], [3, 4, 10]] },
  { id: 'a', type: 'shape', shape: 'arrow', color: '#000', size: 8, x1: 0, y1: 0, x2: 50, y2: 50, startHead: 'dot', endHead: 'bar' },
  { id: 'r', type: 'shape', shape: 'rect', color: '#000', size: 4, x1: 0, y1: 0, x2: 120, y2: 80, text: 'Inside' },
  { id: 'n', type: 'node', shape: 'process', color: '#000', size: 8, x: 0, y: 0, width: 100, height: 60, text: 'Hi', fill: '#d0ebff' },
  { id: 'i', type: 'icon', icon: 'server', color: '#1971c2', size: 8, x: 10, y: 10, width: 72, height: 72, fill: '#ffe3e3' },
  { id: 'img', type: 'image', color: '', assetId: 'abc', x: 0, y: 0, width: 10, height: 10 },
]

describe('sketch files', () => {
  it('round-trips items, view, name and pictures', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3, 250, 251])], { type: 'image/png' })
    const file = await buildSketchFile('My design', items, { x: 5, y: 6, zoom: 2 }, async (id) =>
      id === 'abc' ? { id, blob, width: 10, height: 10, createdAt: 0 } : undefined,
    )
    const opened = parseSketchFile(serializeSketchFile(file))
    expect(opened.name).toBe('My design')
    expect(opened.camera).toEqual({ x: 5, y: 6, zoom: 2 })
    expect(opened.items).toEqual(items)
    expect(opened.skipped).toBe(0)
    expect(opened.assets).toHaveLength(1)
    expect(opened.assets[0].id).toBe('abc')
    expect([...new Uint8Array(await opened.assets[0].blob.arrayBuffer())]).toEqual([1, 2, 3, 250, 251])
  })

  it('rejects files that are not sketches', () => {
    expect(() => parseSketchFile('not json')).toThrow(SketchFileError)
    expect(() => parseSketchFile('{"hello":1}')).toThrow(SketchFileError)
  })

  it('rejects files from a newer version', () => {
    expect(() => parseSketchFile(JSON.stringify({ format: 'quick-sketch', version: 99, items: [] }))).toThrow(/newer/)
  })

  it('skips damaged items but keeps the rest', () => {
    const text = JSON.stringify({
      format: 'quick-sketch',
      version: 1,
      items: [items[0], { id: 'x', type: 'shape', shape: 'line' }, { type: 'mystery' }, 5],
    })
    const opened = parseSketchFile(text)
    expect(opened.items).toHaveLength(1)
    expect(opened.skipped).toBe(3)
  })

  it('makes safe file names', () => {
    expect(sketchFileName('a/b:c')).toBe('a-b-c.quicksketch')
    expect(sketchFileName('  ')).toBe('sketch.quicksketch')
  })
})
