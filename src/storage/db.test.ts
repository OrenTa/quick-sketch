import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  deleteSketch,
  isDefaultName,
  listSketches,
  loadSketch,
  nextUntitledName,
  renameSketch,
  saveSketch,
  type SketchDoc,
} from './db'

const doc = (id: string, updatedAt: number, name = id): SketchDoc => ({
  id,
  name,
  version: 1,
  createdAt: 0,
  updatedAt,
  items: [{ id: 's', type: 'stroke', color: '#000', size: 8, points: [[1, 2, 0]] }],
  camera: { x: 10, y: 20, zoom: 1.5 },
})

describe('sketch storage', () => {
  it('saves, loads, lists newest first, renames and deletes', async () => {
    await saveSketch(doc('a', 100), null)
    await saveSketch(doc('b', 200), null)

    const loaded = await loadSketch('a')
    expect(loaded?.items).toHaveLength(1)
    expect(loaded?.camera).toEqual({ x: 10, y: 20, zoom: 1.5 })

    expect((await listSketches()).map((s) => s.id)).toEqual(['b', 'a'])
    await saveSketch(doc('a', 300), null)
    expect((await listSketches()).map((s) => s.id)).toEqual(['a', 'b'])

    await renameSketch('b', 'Robot ideas')
    expect((await loadSketch('b'))?.name).toBe('Robot ideas')
    expect((await listSketches()).find((s) => s.id === 'b')?.name).toBe('Robot ideas')

    await deleteSketch('a')
    expect(await loadSketch('a')).toBeUndefined()
    expect((await listSketches()).map((s) => s.id)).toEqual(['b'])
  })
})

describe('naming', () => {
  it('picks the next free Untitled number', () => {
    expect(nextUntitledName([])).toBe('Untitled 1')
    expect(nextUntitledName(['Untitled 1', 'Robot', 'Untitled 7'])).toBe('Untitled 8')
  })
  it('recognises default names', () => {
    expect(isDefaultName('Untitled 3')).toBe(true)
    expect(isDefaultName('Untitled 3 copy')).toBe(false)
  })
})
