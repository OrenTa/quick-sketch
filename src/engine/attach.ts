import type { LineAttach, SceneItem, ShapeItem } from './types'

/**
 * Lines and arrows stuck to things (pure — no DOM). A line end that snapped onto a box,
 * rectangle, ellipse, icon, picture or text remembers the spot as a fraction of that item's
 * box, so when the item moves or resizes the end follows it (and the line stretches).
 */

type Pt = [number, number]
interface Frame {
  x: number
  y: number
  w: number
  h: number
}

/** The box a line end is placed in, for items lines can stick to; null for everything else. */
export function attachFrame(item: SceneItem): Frame | null {
  switch (item.type) {
    case 'node':
    case 'icon':
    case 'image':
    case 'text':
      return { x: item.x, y: item.y, w: item.width, h: item.height }
    case 'shape':
      if (item.shape !== 'rect' && item.shape !== 'ellipse') return null
      return {
        x: Math.min(item.x1, item.x2),
        y: Math.min(item.y1, item.y2),
        w: Math.abs(item.x2 - item.x1),
        h: Math.abs(item.y2 - item.y1),
      }
    default:
      return null
  }
}

export function isLine(item: SceneItem): item is ShapeItem {
  return item.type === 'shape' && (item.shape === 'line' || item.shape === 'arrow')
}

/** Stick a line end at `p` onto `target`, or null if lines don't stick to that kind of item. */
export function makeAttach(target: SceneItem | undefined, p: Pt): LineAttach | null {
  const f = target && attachFrame(target)
  if (!f) return null
  return { itemId: target.id, u: f.w > 1e-9 ? (p[0] - f.x) / f.w : 0.5, v: f.h > 1e-9 ? (p[1] - f.y) / f.h : 0.5 }
}

/** Where an attached end is now, on `target` as it is now. */
export function attachPoint(target: SceneItem, a: LineAttach): Pt | null {
  const f = attachFrame(target)
  if (!f || !Number.isFinite(a.u) || !Number.isFinite(a.v)) return null // e.g. a damaged file
  return [f.x + a.u * f.w, f.y + a.v * f.h]
}

/** An end closer than this (world units) to its spot still sits on the item. */
const SAME = 1e-3

/**
 * A line with its attached ends moved onto where their items are now (`lookup` gives the latest
 * version of an item). An end whose item is gone stays where it is, still attached (undo may
 * bring the item back).
 */
export function followAttachments(line: ShapeItem, lookup: (id: string) => SceneItem | undefined): ShapeItem {
  let next = line
  for (const which of ['start', 'end'] as const) {
    const a = which === 'start' ? line.startAttach : line.endAttach
    const target = a && lookup(a.itemId)
    const at = target ? attachPoint(target, a!) : null
    if (at) next = which === 'start' ? { ...next, x1: at[0], y1: at[1] } : { ...next, x2: at[0], y2: at[1] }
  }
  return next
}

/** True if the two points are the same spot (an end that didn't move). */
export function samePoint(a: Pt, b: Pt): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME
}

/** The line with one end (or both) set loose. */
export function detach(line: ShapeItem, which: 'start' | 'end' | 'both'): ShapeItem {
  const { startAttach, endAttach, ...rest } = line
  return {
    ...rest,
    ...(which !== 'start' && which !== 'both' && startAttach ? { startAttach } : {}),
    ...(which !== 'end' && which !== 'both' && endAttach ? { endAttach } : {}),
  }
}

/** True if either end of the line is stuck to one of `ids`. */
export function attachedTo(line: SceneItem, ids: ReadonlySet<string>): line is ShapeItem {
  return (
    line.type === 'shape' &&
    ((!!line.startAttach && ids.has(line.startAttach.itemId)) || (!!line.endAttach && ids.has(line.endAttach.itemId)))
  )
}

/** Ids of the lines/arrows stuck to any of `ids`. */
export function attachedLineIds(items: readonly SceneItem[], ids: ReadonlySet<string>): string[] {
  return items.filter((i) => attachedTo(i, ids)).map((i) => i.id)
}
