import { describe, expect, it } from 'vitest'
import { cloneItems } from './clone'
import type { ConnectorItem, NodeItem, SceneItem, ShapeItem } from './types'

const box = (id: string, x: number): NodeItem => ({ id, type: 'node', shape: 'process', color: '#000', size: 4, x, y: 0, width: 100, height: 50, text: '' })
const conn: ConnectorItem = {
  id: 'c', type: 'connector', color: '#000', size: 4, from: { nodeId: 'a', side: 'right' }, to: { nodeId: 'b', side: 'left' },
  routing: 'straight', points: [], label: '', labelWidth: 0, labelHeight: 0,
}

let n = 0
const ids = () => `n${++n}`

describe('cloneItems', () => {
  it('copies boxes and the arrow between them, linked to the copies', () => {
    n = 0
    const out = cloneItems([box('a', 0), box('b', 200), conn], 10, 20, ids)
    expect(out.map((i) => i.id)).toEqual(['n1', 'n2', 'n3'])
    const c = out[2] as ConnectorItem
    expect(c.from).toEqual({ nodeId: 'n1', side: 'right' })
    expect(c.to).toEqual({ nodeId: 'n2', side: 'left' })
    expect((out[0] as NodeItem).x).toBe(10)
    expect(c.points[0]).toEqual([110, 45])
  })
  it('drops an arrow whose box is not copied, and loosens lines stuck to it', () => {
    const line: ShapeItem = { id: 'l', type: 'shape', shape: 'line', color: '#000', size: 4, x1: 0, y1: 0, x2: 10, y2: 0, startAttach: { itemId: 'zzz', u: 0, v: 0 } }
    const out: SceneItem[] = cloneItems([box('a', 0), conn, line], 0, 0, ids)
    expect(out.map((i) => i.type)).toEqual(['node', 'shape'])
    expect((out[1] as ShapeItem).startAttach).toBeUndefined()
  })
})
