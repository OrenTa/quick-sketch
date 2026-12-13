import { describe, expect, it } from 'vitest'
import { attachedLineIds, attachPoint, detach, followAttachments, makeAttach } from './attach'
import { transformItem, scaleAbout, translation } from './transform'
import type { NodeItem, SceneItem, ShapeItem } from './types'

const box: NodeItem = { id: 'A', type: 'node', shape: 'process', color: '#000', size: 4, x: 0, y: 0, width: 100, height: 50, text: '' }
const ellipse: ShapeItem = { id: 'E', type: 'shape', shape: 'ellipse', color: '#000', size: 4, x1: 300, y1: 100, x2: 200, y2: 0 }
const line = (extra: Partial<ShapeItem> = {}): ShapeItem => ({ id: 'L', type: 'shape', shape: 'arrow', color: '#000', size: 4, x1: 100, y1: 25, x2: 200, y2: 50, ...extra })

describe('line attachments', () => {
  it('only sticks to boxes, rectangles, ellipses, icons, pictures and text', () => {
    expect(makeAttach(box, [100, 25])).toEqual({ itemId: 'A', u: 1, v: 0.5 })
    expect(makeAttach(ellipse, [200, 50])).toEqual({ itemId: 'E', u: 0, v: 0.5 })
    expect(makeAttach(line(), [100, 25])).toBeNull()
    expect(makeAttach(undefined, [0, 0])).toBeNull()
  })

  it('an end follows its box when the box moves', () => {
    const l = line({ startAttach: makeAttach(box, [100, 25])!, endAttach: makeAttach(ellipse, [200, 50])! })
    const moved = transformItem(box, translation(40, 10))
    const items = new Map<string, SceneItem>([['A', moved], ['E', ellipse]])
    const out = followAttachments(l, (id) => items.get(id))
    expect([out.x1, out.y1, out.x2, out.y2]).toEqual([140, 35, 200, 50])
  })

  it('keeps the same spot on the outline when the item is resized', () => {
    const a = makeAttach(ellipse, [250, 0])! // top middle
    const bigger = transformItem(ellipse, scaleAbout(200, 0, 2, 3)) as ShapeItem
    expect(attachPoint(bigger, a)).toEqual([300, 0])
  })

  it('an end whose item is gone stays put (still attached, for undo)', () => {
    const l = line({ startAttach: { itemId: 'gone', u: 0, v: 0 } })
    const out = followAttachments(l, () => undefined)
    expect(out).toEqual(l)
  })

  it('ignores damaged attachment data', () => {
    const l = line({ startAttach: { itemId: 'A', u: NaN, v: 0 } as never })
    expect(followAttachments(l, () => box)).toEqual(l)
  })

  it('detach lets go of one end or both', () => {
    const l = line({ startAttach: { itemId: 'A', u: 1, v: 0.5 }, endAttach: { itemId: 'E', u: 0, v: 0.5 } })
    expect(detach(l, 'start').startAttach).toBeUndefined()
    expect(detach(l, 'start').endAttach).toEqual({ itemId: 'E', u: 0, v: 0.5 })
    expect(detach(l, 'both')).toEqual(line())
  })

  it('finds the lines stuck to given items', () => {
    const l = line({ endAttach: { itemId: 'E', u: 0, v: 0.5 } })
    expect(attachedLineIds([box, ellipse, l], new Set(['E']))).toEqual(['L'])
    expect(attachedLineIds([box, ellipse, l], new Set(['A']))).toEqual([])
  })
})
