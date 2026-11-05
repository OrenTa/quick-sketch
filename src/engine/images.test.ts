import { describe, expect, it } from 'vitest'
import { itemBounds, itemHitTest, itemSelectHit } from './geometry'
import { Scene } from './scene'
import { scaleAbout, transformItem, translation } from './transform'
import type { ImageItem, StrokeItem } from './types'

const img: ImageItem = { id: 'img', type: 'image', color: '', assetId: 'a1', x: 10, y: 20, width: 200, height: 100 }
const stroke = (id: string): StrokeItem => ({ id, type: 'stroke', color: '#000', size: 4, points: [[0, 0, 0]] })
const ids = (scene: Scene) => scene.getItems().map((i) => i.id)

describe('image items', () => {
  it('bounds are exactly the picture box', () => {
    expect(itemBounds(img)).toEqual({ minX: 10, minY: 20, maxX: 210, maxY: 120 })
  })
  it('are hit anywhere inside (select and eraser), not outside', () => {
    expect(itemSelectHit(img, 100, 70, 0)).toBe(true)
    expect(itemHitTest(img, 100, 70, 0)).toBe(true)
    expect(itemHitTest(img, 5, 70, 2)).toBe(false)
    expect(itemHitTest(img, 8, 70, 3)).toBe(true) // eraser radius reaches the edge
  })
  it('move and resize change the box and keep the asset', () => {
    const moved = transformItem(img, translation(5, -5))
    expect([moved.x, moved.y, moved.width, moved.height]).toEqual([15, 15, 200, 100])
    const scaled = transformItem(img, scaleAbout(10, 20, 0.5, 0.5))
    expect([scaled.x, scaled.y, scaled.width, scaled.height]).toEqual([10, 20, 100, 50])
    expect(scaled.assetId).toBe('a1')
  })
})

describe('stacking order', () => {
  it('brings to front and sends to back, keeping relative order; undo/redo restore', () => {
    const scene = new Scene()
    for (const id of ['a', 'b', 'c', 'd']) scene.addItem(stroke(id))
    scene.reorder(['a', 'c'], 'front')
    expect(ids(scene)).toEqual(['b', 'd', 'a', 'c'])
    scene.reorder(['c'], 'back')
    expect(ids(scene)).toEqual(['c', 'b', 'd', 'a'])
    scene.undo()
    expect(ids(scene)).toEqual(['b', 'd', 'a', 'c'])
    scene.undo()
    expect(ids(scene)).toEqual(['a', 'b', 'c', 'd'])
    scene.redo()
    expect(ids(scene)).toEqual(['b', 'd', 'a', 'c'])
  })
  it('does nothing (and adds no undo step) when already in place', () => {
    const scene = new Scene()
    for (const id of ['a', 'b']) scene.addItem(stroke(id))
    scene.reorder(['b'], 'front')
    scene.undo() // undoes the add of b, not a no-op reorder
    expect(ids(scene)).toEqual(['a'])
  })
  it('undoing a reorder keeps later edits to the items', () => {
    const scene = new Scene()
    scene.addItem(stroke('a'))
    scene.addItem(img)
    scene.reorder(['img'], 'back')
    scene.updateItem({ ...img, x: 999 })
    scene.undo() // undo the move
    scene.undo() // undo the reorder
    expect(ids(scene)).toEqual(['a', 'img'])
  })
})
