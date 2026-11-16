import { describe, expect, it, vi } from 'vitest'
import { Scene } from './scene'
import type { StrokeItem, TextItem } from './types'

const stroke = (id: string): StrokeItem => ({ id, type: 'stroke', color: '#000', size: 8, points: [[0, 0, 0]] })
const text = (id: string, value: string): TextItem => ({
  id, type: 'text', color: '#000', x: 0, y: 0, text: value, fontSize: 24, width: 10, height: 30,
})
const ids = (scene: Scene) => scene.getItems().map((s) => s.id)

describe('Scene', () => {
  it('adds items and undoes/redoes them in order', () => {
    const scene = new Scene()
    scene.addItem(stroke('a'))
    scene.addItem(stroke('b'))
    expect(ids(scene)).toEqual(['a', 'b'])

    expect(scene.undo()).toBe(true)
    expect(ids(scene)).toEqual(['a'])
    expect(scene.canRedo).toBe(true)

    expect(scene.redo()).toBe(true)
    expect(ids(scene)).toEqual(['a', 'b'])
    expect(scene.canRedo).toBe(false)
  })

  it('returns false when there is nothing to undo or redo', () => {
    const scene = new Scene()
    expect(scene.undo()).toBe(false)
    expect(scene.redo()).toBe(false)
  })

  it('clears the redo stack when a new command runs', () => {
    const scene = new Scene()
    scene.addItem(stroke('a'))
    scene.undo()
    scene.addItem(stroke('b'))
    expect(scene.canRedo).toBe(false)
    expect(ids(scene)).toEqual(['b'])
  })

  it('restores removed items at their original z-order on undo', () => {
    const scene = new Scene()
    for (const id of ['a', 'b', 'c', 'd', 'e']) scene.addItem(stroke(id))
    scene.removeItems(['b', 'd'])
    expect(ids(scene)).toEqual(['a', 'c', 'e'])
    scene.undo()
    expect(ids(scene)).toEqual(['a', 'b', 'c', 'd', 'e'])
    scene.redo()
    expect(ids(scene)).toEqual(['a', 'c', 'e'])
  })

  it('updates an item in place and undoes the update', () => {
    const scene = new Scene()
    scene.addItem(stroke('a'))
    scene.addItem(text('t', 'hello'))
    scene.addItem(stroke('b'))
    scene.updateItem(text('t', 'hello world'))
    expect(ids(scene)).toEqual(['a', 't', 'b'])
    expect((scene.getItems()[1] as TextItem).text).toBe('hello world')
    scene.undo()
    expect((scene.getItems()[1] as TextItem).text).toBe('hello')
    scene.redo()
    expect((scene.getItems()[1] as TextItem).text).toBe('hello world')
  })

  it('ignores updates and removals of unknown ids without creating history', () => {
    const scene = new Scene()
    scene.removeItems(['nope'])
    scene.updateItem(text('nope', 'x'))
    expect(scene.canUndo).toBe(false)
  })

  it('load replaces content and clears history', () => {
    const scene = new Scene()
    scene.addItem(stroke('a'))
    scene.load([stroke('x'), stroke('y')])
    expect(ids(scene)).toEqual(['x', 'y'])
    expect(scene.canUndo).toBe(false)
  })

  it('notifies onChange for every mutation', () => {
    const scene = new Scene()
    const onChange = vi.fn()
    scene.onChange = onChange
    scene.addItem(stroke('a'))
    scene.undo()
    scene.redo()
    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('joinPrevious makes an update undo together with the step before it', () => {
    const scene = new Scene()
    const a = { id: 'a', type: 'shape', shape: 'rect', color: '#000', size: 4, x1: 0, y1: 0, x2: 10, y2: 10 } as const
    const b = { ...a, id: 'b', y1: 20, y2: 30 }
    scene.addItems([a, b])
    scene.removeItems(['a'])
    scene.updateItems([{ ...b, y1: 0, y2: 10 }], { joinPrevious: true })
    expect(scene.getItems()).toHaveLength(1)
    expect((scene.getItems()[0] as typeof b).y1).toBe(0)
    scene.undo() // one step: b back up AND a back
    expect(scene.getItems().map((i) => i.id)).toEqual(['a', 'b'])
    expect((scene.getItems()[1] as typeof b).y1).toBe(20)
    scene.redo()
    expect(scene.getItems().map((i) => i.id)).toEqual(['b'])
    expect((scene.getItems()[0] as typeof b).y1).toBe(0)
  })

  it('joins several removals into one undo step that restores the exact order', () => {
    const scene = new Scene()
    scene.addItems([stroke('a'), stroke('b'), stroke('c'), stroke('d')])
    scene.removeItems(['b'])
    scene.removeItems(['d'], { joinPrevious: true })
    scene.removeItems(['a'], { joinPrevious: true })
    expect(ids(scene)).toEqual(['c'])
    scene.undo()
    expect(ids(scene)).toEqual(['a', 'b', 'c', 'd'])
    scene.redo()
    expect(ids(scene)).toEqual(['c'])
  })
})
