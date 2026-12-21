import { rerouteConnector } from './flow'
import { newId } from './id'
import { transformItem, translation } from './transform'
import type { ConnectorEnd, NodeItem, SceneItem } from './types'

/**
 * Copies of `items` moved by (dx, dy), each with a fresh id. Links between them are kept:
 * an arrow joining two copied boxes joins the copies, and a line stuck to a copied item
 * sticks to its copy. Links to anything not copied are dropped (an arrow attached to a box
 * that isn't copied is left out entirely). Used by Duplicate and by stamps.
 */
export function cloneItems(items: readonly SceneItem[], dx: number, dy: number, makeId: () => string = newId): SceneItem[] {
  const m = translation(dx, dy)
  const newIds = new Map(items.map((i) => [i.id, makeId()]))
  const copiedNodes = new Set(items.filter((i) => i.type === 'node').map((i) => i.id))
  const copies: SceneItem[] = []
  for (const item of items) {
    if (item.type === 'connector') {
      const remap = (end: ConnectorEnd): ConnectorEnd | null =>
        'nodeId' in end
          ? copiedNodes.has(end.nodeId)
            ? { nodeId: newIds.get(end.nodeId)!, side: end.side }
            : null
          : { x: end.x + dx, y: end.y + dy }
      const from = remap(item.from)
      const to = remap(item.to)
      if (from && to) copies.push({ ...transformItem(item, m), id: newIds.get(item.id)!, from, to })
    } else {
      let copy: SceneItem = { ...transformItem(item, m), id: newIds.get(item.id)! }
      if (copy.type === 'shape' && (copy.startAttach || copy.endAttach)) {
        const { startAttach, endAttach, ...rest } = copy
        const remap = (a: typeof startAttach) => (a && newIds.has(a.itemId) ? { ...a, itemId: newIds.get(a.itemId)! } : null)
        const s = remap(startAttach)
        const e = remap(endAttach)
        copy = { ...rest, ...(s ? { startAttach: s } : {}), ...(e ? { endAttach: e } : {}) }
      }
      copies.push(copy)
    }
  }
  const lookup = (id: string) => copies.find((c): c is NodeItem => c.id === id && c.type === 'node')
  return copies.map((c) => (c.type === 'connector' ? rerouteConnector(c, lookup) : c))
}
