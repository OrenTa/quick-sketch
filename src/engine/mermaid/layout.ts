import { simplify, type Pt } from '../flow'
import type { Side } from '../types'
import type { FlowDir } from './graph'

/**
 * Layered graph layout (pure): boxes go on ranks so arrows point one way, are ordered to avoid
 * crossings, and arrows get right-angle routes that go around everything in between.
 *
 * Everything is computed top-to-bottom ("layout space") and turned to the asked direction at the
 * end. An arrow spanning several ranks gets an invisible stop on each rank it passes, so room is
 * kept for it; a label is such a stop with a size. Arrows going back up leave and arrive at the
 * right side of their boxes, in a strip reserved next to the box.
 */

export interface LayoutNode {
  id: string
  width: number
  height: number
  parent: string | null
}

export interface LayoutGroup {
  id: string
  parent: string | null
  titleWidth: number
  titleHeight: number
}

export interface LayoutEdge {
  /** Node or group ids. */
  from: string
  to: string
  labelWidth: number
  labelHeight: number
  minLen: number
}

export interface EdgeRoute {
  points: Pt[]
  /** Box side it leaves from / arrives at; null when that end is a group's border. */
  fromSide: Side | null
  toSide: Side | null
  /** Where along the route (0..1) the label sits. */
  labelAt: number
}

export interface Layout {
  /** Top-left corners. */
  nodes: Map<string, { x: number; y: number }>
  groups: Map<string, { x: number; y: number; width: number; height: number }>
  /** One per edge, in order; null = no route worked out (use the automatic one). */
  edges: (EdgeRoute | null)[]
}

const NODE_SEP = 44
const LINE_SEP = 22
const GROUP_SEP = 30
const GROUP_PAD = 22
const TITLE_GAP = 6
const LANE = 20
/** Space between ranks: from a box to the first horizontal run, between runs, and into the next box. */
const RUN_BEFORE = 20
const RUN_STEP = 12
const RUN_AFTER = 26

/** Something placed on a rank: a box, or an invisible stop of an arrow or group. */
interface Item {
  kind: 'node' | 'line' | 'filler'
  parent: string | null
  rank: number
  /** Half widths left and right of the center. */
  left: number
  right: number
  height: number
  x: number
}

interface Segment {
  a: Item
  b: Item
  /** Offsets from the item centers where the line meets them. */
  aOff: number
  bOff: number
  weight: number
}

interface Chain {
  back: boolean
  items: Item[]
  segments: Segment[]
  label: Item | null
}

export function layoutGraph(nodes: LayoutNode[], edges: LayoutEdge[], groups: LayoutGroup[], dir: FlowDir): Layout {
  const sideways = dir === 'LR' || dir === 'RL'
  const groupById = new Map(groups.map((g) => [g.id, g]))
  const parentOf = new Map<string, string | null>([...nodes, ...groups].map((n) => [n.id, n.parent]))

  /** Groups around something, outermost first. */
  const pathCache = new Map<string | null, string[]>([[null, []]])
  const groupPath = (parent: string | null): string[] => {
    let p = pathCache.get(parent)
    if (!p) pathCache.set(parent, (p = [...groupPath(parentOf.get(parent!) ?? null), parent!]))
    return p
  }
  const members = new Map<string, string[]>(groups.map((g) => [g.id, []]))
  for (const n of nodes) for (const g of groupPath(n.parent)) members.get(g)!.push(n.id)

  // ---- ranks ----
  const { rank, isBack } = assignRanks(nodes, edges, members)
  const pickEnd = (id: string, last: boolean): string => {
    const inside = members.get(id)
    if (!inside) return id
    const target = inside.reduce((r, n) => (last ? Math.max(r, rank.get(n)!) : Math.min(r, rank.get(n)!)), last ? -Infinity : Infinity)
    const candidates = inside.filter((n) => rank.get(n) === target)
    return candidates[Math.floor((candidates.length - 1) / 2)]
  }
  const ends = edges.map((e, i) => {
    const back = isBack[i]
    // Upper end first. For an arrow going back up that's its target.
    const from = pickEnd(e.from, !back)
    const to = pickEnd(e.to, back)
    return { from, to, back: rank.get(from)! > rank.get(to)!, flat: from !== to && rank.get(from) === rank.get(to) }
  })

  // Labels get ranks of their own, in between.
  const maxRank = Math.max(0, ...rank.values())
  const labelGap = edges.map((e, i) => {
    const { from, to, back, flat } = ends[i]
    if (!e.labelWidth || flat || from === to) return -1
    return back ? rank.get(from)! - 1 : rank.get(from)!
  })
  const newRank: number[] = []
  for (let r = 0, out = 0; r <= maxRank; r++, out++) {
    newRank[r] = out
    if (labelGap.includes(r)) out++
  }
  const rankCount = newRank[maxRank] + 1

  // ---- items ----
  const ranks: Item[][] = Array.from({ length: rankCount }, () => [])
  const strip = new Map<string, number>()
  /** Reserve room right of a box; returns the lane's distance from the box's side. */
  const addLane = (id: string, before: number, after: number): number => {
    const at = (strip.get(id) ?? 0) + before
    strip.set(id, at + after)
    return at
  }
  const items = new Map<string, Item>()
  for (const n of nodes) {
    const [w, h] = sideways ? [n.height, n.width] : [n.width, n.height]
    const item: Item = { kind: 'node', parent: n.parent, rank: newRank[rank.get(n.id)!], left: w / 2, right: w / 2, height: h, x: 0 }
    items.set(n.id, item)
    ranks[item.rank].push(item)
  }
  const halfWidth = (id: string) => items.get(id)!.left

  const loops = new Map<number, number>()
  edges.forEach((e, i) => {
    if (ends[i].from !== ends[i].to) return
    const lw = sideways ? e.labelHeight : e.labelWidth
    loops.set(i, addLane(ends[i].from, Math.max(LANE, lw / 2 + 8), Math.max(0, lw / 2)))
  })

  const chains = edges.map((e, i): Chain | null => {
    const { from, to, back, flat } = ends[i]
    if (from === to || flat) return null
    const [upper, lower] = back ? [to, from] : [from, to]
    const upperOff = back ? halfWidth(upper) + addLane(upper, LANE, 0) : 0
    const lowerOff = back ? halfWidth(lower) + addLane(lower, LANE, 0) : 0
    // The line stays inside the innermost group holding both ends.
    const pa = groupPath(parentOf.get(e.from) ?? null)
    const pb = groupPath(parentOf.get(e.to) ?? null)
    let common = 0
    while (common < pa.length && pa[common] === pb[common]) common++
    const parent = common ? pa[common - 1] : null

    const start = items.get(upper)!
    const end = items.get(lower)!
    const labelRank = labelGap[i] >= 0 ? newRank[labelGap[i]] + 1 : -1
    const chain: Chain = { back, items: [start], segments: [], label: null }
    for (let r = start.rank + 1; r < end.rank; r++) {
      const isLabel = r === labelRank
      const [lw, lh] = sideways ? [e.labelHeight, e.labelWidth] : [e.labelWidth, e.labelHeight]
      const stop: Item = { kind: 'line', parent, rank: r, left: isLabel ? lw / 2 + 6 : 0, right: isLabel ? lw / 2 + 6 : 0, height: isLabel ? lh + 8 : 0, x: 0 }
      if (isLabel) chain.label = stop
      ranks[r].push(stop)
      chain.items.push(stop)
    }
    chain.items.push(end)
    for (let k = 1; k < chain.items.length; k++) {
      const a = chain.items[k - 1]
      const b = chain.items[k]
      const lines = (a.kind === 'line' ? 1 : 0) + (b.kind === 'line' ? 1 : 0)
      chain.segments.push({ a, b, aOff: a === start ? upperOff : 0, bOff: b === end ? lowerOff : 0, weight: [1, 2, 6][lines] * (back ? 0.3 : 1) })
    }
    return chain
  })
  for (const [id, extra] of strip) items.get(id)!.right += extra

  // A group reserves its place on every rank between its first and last.
  const span = new Map<string, { first: number; last: number }>()
  for (const g of [...groups].sort((a, b) => groupPath(b.id).length - groupPath(a.id).length)) {
    const own = ranks.flat().filter((i) => groupPath(i.parent).includes(g.id))
    const first = Math.min(...own.map((i) => i.rank))
    const last = Math.max(...own.map((i) => i.rank))
    span.set(g.id, { first, last })
    for (let r = first; r <= last; r++) {
      if (!own.some((i) => i.rank === r)) ranks[r].push({ kind: 'filler', parent: g.id, rank: r, left: 0, right: 0, height: 0, x: 0 })
    }
  }

  const segments = chains.flatMap((c) => c?.segments ?? [])
  const itemPath = (i: Item) => groupPath(i.parent)
  orderRanks(ranks, segments, itemPath)

  // ---- across ----
  const [padStart, padEnd] = sideways
    ? [(g: LayoutGroup) => GROUP_PAD + (g.titleHeight ? g.titleHeight + TITLE_GAP : 0), () => GROUP_PAD]
    : [() => GROUP_PAD, () => GROUP_PAD]
  const bounds = placeAcross(ranks, segments, itemPath, groups, {
    start: (id) => padStart(groupById.get(id)!),
    end: () => padEnd(),
    min: (id) => (sideways ? 0 : groupById.get(id)!.titleWidth + 24),
  })

  // ---- along ----
  const runs = ranks.slice(1).map((_, r) => horizontalRuns(segments.filter((s) => s.a.rank === r)))
  const title = (id: string) => {
    const g = groupById.get(id)!
    return g.titleHeight && !sideways ? g.titleHeight + TITLE_GAP : 0
  }
  // Space a group takes outside its first / last rank, including groups nested in it that begin / end there too.
  const outside = (id: string, which: 'first' | 'last'): number => {
    const own = GROUP_PAD + ((which === 'first') === (dir !== 'BT') ? title(id) : 0)
    const nested = groups.filter((g) => g.parent === id && span.get(g.id)![which] === span.get(id)![which])
    return own + Math.max(0, ...nested.map((g) => outside(g.id, which)))
  }
  const around = (r: number, which: 'first' | 'last') =>
    Math.max(0, ...groups.filter((g) => span.get(g.id)![which] === r).map((g) => outside(g.id, which)))

  const rankHeight = ranks.map((items) => Math.max(0, ...items.map((i) => i.height)))
  const top: number[] = []
  const runY: number[] = []
  const stack = () => {
    let y = 0
    for (let r = 0; r < rankCount; r++) {
      if (r > 0) {
        const n = runs[r - 1].count
        const toLabel = !ranks[r].some((i) => i.kind === 'node')
        const fromLabel = !ranks[r - 1].some((i) => i.kind === 'node')
        const zone = y + around(r - 1, 'last') + (fromLabel ? 8 : RUN_BEFORE)
        runY[r - 1] = zone
        y = zone + Math.max(0, n - 1) * RUN_STEP + (toLabel ? 8 : RUN_AFTER) + around(r, 'first')
      }
      top[r] = y
      y += rankHeight[r]
    }
  }
  stack()
  if (sideways) {
    // The title runs along the ranks here: make sure it fits.
    for (const g of groups) {
      const { first, last } = span.get(g.id)!
      const size = top[last] + rankHeight[last] - top[first] + outside(g.id, 'first') + outside(g.id, 'last')
      const missing = g.titleWidth + 24 - size
      if (missing > 0) {
        rankHeight[last] += missing
        stack()
      }
    }
  }
  const centerY = (r: number) => top[r] + rankHeight[r] / 2

  // ---- to the asked direction ----
  const turn = ([x, y]: Pt): Pt => (dir === 'TB' ? [x, y] : dir === 'BT' ? [x, -y] : dir === 'LR' ? [y, x] : [-y, x])
  const down: Side = ({ TB: 'bottom', BT: 'top', LR: 'right', RL: 'left' } as const)[dir]
  const up: Side = ({ TB: 'top', BT: 'bottom', LR: 'left', RL: 'right' } as const)[dir]
  const beside: Side = sideways ? 'bottom' : 'right'

  const out: Layout = { nodes: new Map(), groups: new Map(), edges: [] }
  for (const n of nodes) {
    const item = items.get(n.id)!
    const [cx, cy] = turn([item.x, centerY(item.rank)])
    out.nodes.set(n.id, { x: cx - n.width / 2, y: cy - n.height / 2 })
  }
  for (const g of groups) {
    const { first, last } = span.get(g.id)!
    const b = bounds.get(g.id)!
    const p = turn([b.min, top[first] - outside(g.id, 'first')])
    const q = turn([b.max, top[last] + rankHeight[last] + outside(g.id, 'last')])
    out.groups.set(g.id, { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), width: Math.abs(p[0] - q[0]), height: Math.abs(p[1] - q[1]) })
  }

  out.edges = edges.map((e, i): EdgeRoute | null => {
    const chain = chains[i]
    let pts: Pt[]
    let labelPt: Pt | null = null
    let back = true
    if (loops.has(i)) {
      const item = items.get(ends[i].from)!
      const cy = centerY(item.rank)
      const y = cy - item.height / 2 - 14
      const lane = item.x + item.left + loops.get(i)!
      pts = [[item.x + item.left, cy], [lane, cy], [lane, y], [item.x, y], [item.x, cy - item.height / 2]]
      labelPt = [lane, (cy + y) / 2]
    } else if (chain) {
      back = chain.back
      const [first, last] = [chain.items[0], chain.items[chain.items.length - 1]]
      const s0 = chain.segments[0]
      const s1 = chain.segments[chain.segments.length - 1]
      pts = back
        ? [[first.x + first.left, centerY(first.rank)], [first.x + s0.aOff, centerY(first.rank)]]
        : [[first.x, centerY(first.rank) + first.height / 2]]
      for (const s of chain.segments) {
        const y = runY[s.a.rank] + (runs[s.a.rank].track.get(s) ?? 0) * RUN_STEP
        pts.push([s.a.x + s.aOff, y], [s.b.x + s.bOff, y])
      }
      if (back) pts.push([last.x + s1.bOff, centerY(last.rank)], [last.x + last.left, centerY(last.rank)])
      else pts.push([last.x, centerY(last.rank) - last.height / 2])
      if (back) pts.reverse()
      if (chain.label) labelPt = [chain.label.x, centerY(chain.label.rank)]
    } else return null

    let points = simplify(pts.map(turn))
    const fromGroup = out.groups.get(e.from)
    const toGroup = out.groups.get(e.to)
    if (fromGroup) points = leaveBox(points, fromGroup)
    if (toGroup) points = leaveBox([...points].reverse(), toGroup).reverse()
    const loop = loops.has(i)
    return {
      points,
      fromSide: fromGroup ? null : back ? beside : down,
      toSide: toGroup ? null : loop ? up : back ? beside : up,
      labelAt: labelPt ? positionAlong(points, turn(labelPt)) : 0.5,
    }
  })
  return out
}

// ---- ranks -----------------------------------------------------------------------------

/**
 * Rank per box: each arrow goes at least `minLen` ranks down. Arrows are taken in the order they
 * were written; one that would close a circle becomes a "back" arrow and doesn't count.
 */
function assignRanks(nodes: LayoutNode[], edges: LayoutEdge[], members: Map<string, string[]>) {
  const next = new Map<string, { to: string; len: number }[]>(nodes.map((n) => [n.id, []]))
  const reaches = (from: string[], targets: Set<string>): boolean => {
    const seen = new Set(from)
    const todo = [...from]
    while (todo.length) {
      const id = todo.pop()!
      if (targets.has(id)) return true
      for (const e of next.get(id)!) if (!seen.has(e.to)) seen.add(e.to), todo.push(e.to)
    }
    return false
  }
  const isBack = edges.map((e) => {
    const from = members.get(e.from) ?? [e.from]
    const to = members.get(e.to) ?? [e.to]
    if (e.from === e.to) return false
    if (reaches(to, new Set(from))) return true
    for (const a of from) for (const b of to) next.get(a)!.push({ to: b, len: e.minLen })
    return false
  })

  const incoming = new Map(nodes.map((n) => [n.id, 0]))
  for (const list of next.values()) for (const e of list) incoming.set(e.to, incoming.get(e.to)! + 1)
  const inCount = new Map(incoming)
  const rank = new Map(nodes.map((n) => [n.id, 0]))
  const order = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id)
  for (let k = 0; k < order.length; k++) {
    for (const e of next.get(order[k])!) {
      rank.set(e.to, Math.max(rank.get(e.to)!, rank.get(order[k])! + e.len))
      incoming.set(e.to, incoming.get(e.to)! - 1)
      if (!incoming.get(e.to)) order.push(e.to)
    }
  }
  // Pull boxes that mostly feed others down next to what they feed.
  for (const id of [...order].reverse()) {
    const outs = next.get(id)!
    if (outs.length > inCount.get(id)!) rank.set(id, Math.min(...outs.map((e) => rank.get(e.to)! - e.len)))
  }
  const lowest = Math.min(...rank.values())
  for (const [id, r] of rank) rank.set(id, r - lowest)
  return { rank, isBack }
}

// ---- order within ranks ------------------------------------------------------------------

/** Sort every rank (in place) so few lines cross, keeping each group together and on the same side of other groups. */
function orderRanks(ranks: Item[][], segments: Segment[], pathOf: (i: Item) => string[]): void {
  const above = new Map<Item, Segment[]>()
  const below = new Map<Item, Segment[]>()
  const add = (m: Map<Item, Segment[]>, k: Item, s: Segment) => (m.has(k) ? m.get(k)!.push(s) : m.set(k, [s]))
  for (const s of segments) {
    add(below, s.a, s)
    add(above, s.b, s)
  }
  const pos = new Map<Item, number>()
  const index = (rank: Item[]) => rank.forEach((i, k) => pos.set(i, k))
  ranks.forEach(index)

  /** Where groups stand relative to their siblings: the same on all ranks, or their outlines would overlap. */
  const groupPos = new Map<string, number>()
  const measureGroups = () => {
    const sums = new Map<string, [number, number]>()
    for (const rank of ranks)
      rank.forEach((item, k) => {
        for (const g of pathOf(item)) {
          const s = sums.get(g) ?? [0, 0]
          sums.set(g, [s[0] + (k + 0.5) / rank.length, s[1] + 1])
        }
      })
    // The tiny tie-breaker keeps the order they were written in.
    let n = 0
    for (const [g, [sum, count]] of sums) groupPos.set(g, sum / count + 1e-6 * n++)
  }

  const arrange = (list: Item[], key: (i: Item) => number, depth = 0): Item[] => {
    const units = new Map<string | Item, Item[]>()
    for (const item of list) {
      const unit = pathOf(item)[depth] ?? item
      if (units.has(unit)) units.get(unit)!.push(item)
      else units.set(unit, [item])
    }
    const sorted = [...units].map(([unit, items]) => ({ unit, items, key: items.reduce((s, i) => s + key(i), 0) / items.length }))
    sorted.sort((a, b) => a.key - b.key)
    const groupsInOrder = sorted.filter((u) => typeof u.unit === 'string').sort((a, b) => groupPos.get(a.unit as string)! - groupPos.get(b.unit as string)!)
    return sorted.flatMap((u) => {
      if (typeof u.unit !== 'string') return u.items
      return arrange(groupsInOrder.shift()!.items, key, depth + 1)
    })
  }

  const crossingsBetween = (segs: Segment[]): number => {
    let n = 0
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const d1 = pos.get(segs[i].a)! - pos.get(segs[j].a)! || segs[i].aOff - segs[j].aOff
        const d2 = pos.get(segs[i].b)! - pos.get(segs[j].b)! || segs[i].bOff - segs[j].bOff
        if (d1 * d2 < 0) n++
      }
    }
    return n
  }
  const byRank = ranks.map((_, r) => segments.filter((s) => s.a.rank === r))
  const total = () => byRank.reduce((n, segs) => n + crossingsBetween(segs), 0)

  /** Swap neighbors when that alone removes crossings. */
  const swapPass = () => {
    ranks.forEach((rank, r) => {
      for (let k = 1; k < rank.length; k++) {
        const [a, b] = [rank[k - 1], rank[k]]
        if (a.parent !== b.parent) continue
        const near = [...(r ? byRank[r - 1] : []), ...byRank[r]]
        const up = near.filter((s) => s.b === a || s.b === b)
        const down = near.filter((s) => s.a === a || s.a === b)
        const before = crossingsBetween(up) + crossingsBetween(down)
        pos.set(a, k)
        pos.set(b, k - 1)
        if (crossingsBetween(up) + crossingsBetween(down) < before) [rank[k - 1], rank[k]] = [b, a]
        else {
          pos.set(a, k - 1)
          pos.set(b, k)
        }
      }
    })
  }

  let best = Infinity
  let bestRanks: Item[][] = []
  const SWEEPS = 16
  for (let sweep = 0; sweep <= SWEEPS; sweep++) {
    if (sweep <= SWEEPS / 2) measureGroups()
    const downward = sweep % 2 === 0
    const order = ranks.map((_, r) => r)
    if (!downward) order.reverse()
    for (const r of order) {
      const links = downward ? above : below
      const mean = (item: Item) => {
        const segs = links.get(item)
        // The first sweep starts from the order things were written in.
        if (!segs) return pos.get(item)!
        return segs.reduce((n, s) => n + (downward ? pos.get(s.a)! + Math.sign(s.aOff) * 0.4 : pos.get(s.b)! + Math.sign(s.bOff) * 0.4), 0) / segs.length
      }
      const keys = new Map(ranks[r].map((i) => [i, mean(i)]))
      ranks[r] = arrange(ranks[r], (i) => keys.get(i)!)
      index(ranks[r])
    }
    swapPass()
    const crossings = total()
    if (crossings < best) {
      best = crossings
      bestRanks = ranks.map((r) => [...r])
    }
    if (best === 0) break
  }
  bestRanks.forEach((rank, r) => (ranks[r] = rank))
}

// ---- positions across the ranks ------------------------------------------------------------

interface Var {
  x: number
  weight: number
}
/** b.x ≥ a.x + gap */
interface Constraint {
  a: Var
  b: Var
  gap: number
}

/**
 * Set every item's `x`: as close as possible to what it's connected to, without overlaps and with
 * nothing foreign inside a group's outline. Returns the groups' extents.
 */
function placeAcross(
  ranks: Item[][],
  segments: Segment[],
  pathOf: (i: Item) => string[],
  groups: LayoutGroup[],
  pad: { start(id: string): number; end(id: string): number; min(id: string): number },
): Map<string, { min: number; max: number }> {
  const vars = new Map<Item, Var>()
  const edges = new Map(groups.map((g) => [g.id, { min: { x: 0, weight: 0.02 }, max: { x: 0, weight: 0.02 } }]))
  for (const item of ranks.flat()) vars.set(item, { x: 0, weight: 0.05 })
  const constraints: Constraint[] = []

  interface Edge {
    v: Var
    off: number
  }
  const walk = (list: Item[], depth: number, group: string | null) => {
    const units: { left: Edge; right: Edge; kind: 'group' | Item['kind'] }[] = []
    for (let k = 0; k < list.length; ) {
      const g = pathOf(list[k])[depth]
      if (g === undefined) {
        const v = vars.get(list[k])!
        units.push({ left: { v, off: list[k].left }, right: { v, off: list[k].right }, kind: list[k].kind })
        k++
        continue
      }
      let end = k
      while (end < list.length && pathOf(list[end])[depth] === g) end++
      walk(list.slice(k, end), depth + 1, g)
      units.push({ left: { v: edges.get(g)!.min, off: 0 }, right: { v: edges.get(g)!.max, off: 0 }, kind: 'group' })
      k = end
    }
    for (let k = 1; k < units.length; k++) {
      const [p, q] = [units[k - 1], units[k]]
      const sep = p.kind === 'group' || q.kind === 'group' ? GROUP_SEP : p.kind === 'node' && q.kind === 'node' ? NODE_SEP : LINE_SEP
      constraints.push({ a: p.right.v, b: q.left.v, gap: p.right.off + sep + q.left.off })
    }
    if (group !== null && units.length) {
      const [first, last] = [units[0], units[units.length - 1]]
      constraints.push({ a: edges.get(group)!.min, b: first.left.v, gap: pad.start(group) + first.left.off })
      constraints.push({ a: last.right.v, b: edges.get(group)!.max, gap: pad.end(group) + last.right.off })
    }
  }
  for (const rank of ranks) walk(rank, 0, null)
  for (const g of groups) constraints.push({ a: edges.get(g.id)!.min, b: edges.get(g.id)!.max, gap: pad.min(g.id) })

  const all = [...vars.values(), ...[...edges.values()].flatMap((e) => [e.min, e.max])]
  /** Constraints sorted so pushing right in one pass satisfies all of them. */
  const outgoing = new Map<Var, Constraint[]>(all.map((v) => [v, []]))
  const waiting = new Map<Var, number>(all.map((v) => [v, 0]))
  for (const c of constraints) {
    outgoing.get(c.a)!.push(c)
    waiting.set(c.b, waiting.get(c.b)! + 1)
  }
  const queue = all.filter((v) => !waiting.get(v))
  const ordered: Constraint[] = []
  for (let k = 0; k < queue.length; k++) {
    for (const c of outgoing.get(queue[k])!) {
      ordered.push(c)
      waiting.set(c.b, waiting.get(c.b)! - 1)
      if (!waiting.get(c.b)) queue.push(c.b)
    }
  }
  const pushRight = () => {
    for (const c of ordered) c.b.x = Math.max(c.b.x, c.a.x + c.gap)
  }
  pushRight()

  const links = segments.map((s) => ({ a: vars.get(s.a)!, b: vars.get(s.b)!, d: s.aOff - s.bOff, w: s.weight }))
  for (const l of links) {
    l.a.weight += l.w
    l.b.weight += l.w
  }
  for (let round = 0; round < 80; round++) {
    // Pull everything toward its neighbors…
    const pull = new Map<Var, number>()
    for (const l of links) {
      const gap = l.a.x + l.d - l.b.x
      pull.set(l.a, (pull.get(l.a) ?? 0) - gap * l.w)
      pull.set(l.b, (pull.get(l.b) ?? 0) + gap * l.w)
    }
    for (const [v, p] of pull) v.x += (p / v.weight) * 0.55
    // …then to the nearest positions where nothing overlaps (Hildreth's method).
    const force = new Float64Array(ordered.length)
    for (let it = 0; it < 60; it++) {
      let moved = 0
      ordered.forEach((c, k) => {
        const want = force[k] + (c.gap - (c.b.x - c.a.x)) / (1 / c.a.weight + 1 / c.b.weight)
        const f = Math.max(0, want)
        const delta = f - force[k]
        if (!delta) return
        force[k] = f
        c.a.x -= delta / c.a.weight
        c.b.x += delta / c.b.weight
        moved = Math.max(moved, Math.abs(delta / c.a.weight), Math.abs(delta / c.b.weight))
      })
      if (moved < 0.05) break
    }
  }
  pushRight()
  const count = (key: (s: Segment) => string | Item) => {
    const n = new Map<string | Item, number>()
    for (const s of segments) n.set(key(s), (n.get(key(s)) ?? 0) + 1)
    return n
  }
  const downs = count((s) => s.a)
  const ups = count((s) => s.b)
  const borders = new Set([...edges.values()].flatMap((e) => [e.min, e.max]))
  const reachOf = (s: Segment) => (s.a.kind === 'line' && s.b.kind === 'line' ? 400 : s.a.kind === 'line' || s.b.kind === 'line' ? 90 : 40)
  straighten(
    segments.map((s, k) => ({ ...links[k], reach: reachOf(s), single: downs.get(s.a) === 1 && ups.get(s.b) === 1 })),
    ordered,
    borders,
  )
  // Pull the outlines tight around what's in them, innermost first.
  const depth = (g: LayoutGroup): number => (g.parent ? depth(groups.find((p) => p.id === g.parent)!) + 1 : 0)
  for (const g of [...groups].sort((p, q) => depth(q) - depth(p))) {
    const { min, max } = edges.get(g.id)!
    const inner = ordered.filter((c) => c.a === min && c.b !== max).map((c) => c.b.x - c.gap)
    if (inner.length) min.x = Math.min(...inner)
    max.x = Math.max(...ordered.filter((c) => c.b === max).map((c) => c.a.x + c.gap))
  }

  for (const [item, v] of vars) item.x = v.x
  return new Map([...edges].map(([id, e]) => [id, { min: e.min.x, max: e.max.x }]))
}

interface Link {
  a: Var
  b: Var
  /** b.x - a.x when the line is straight. */
  d: number
  /** How far off straight it may be and still be straightened. */
  reach: number
  /** Goes first: the only line at both of its ends. */
  single: boolean
}

/**
 * Lines that are nearly straight become exactly straight, where there's room to shift things.
 * Group borders give way (outward) when something inside them moves.
 */
function straighten(links: Link[], constraints: Constraint[], borders: Set<Var>): void {
  const together = new Map<Var, Set<Var>>()
  const groupOf = (v: Var) => together.get(v) ?? new Set([v])
  const touching = new Map<Var, Constraint[]>()
  for (const c of constraints) for (const v of [c.a, c.b]) touching.has(v) ? touching.get(v)!.push(c) : touching.set(v, [c])

  const tryShift = (group: Set<Var>, dx: number): boolean => {
    const before = new Map<Var, number>()
    const move = (v: Var, x: number) => {
      if (!before.has(v)) before.set(v, v.x)
      v.x = x
    }
    for (const v of group) move(v, v.x + dx)
    const todo = [...group]
    while (todo.length) {
      const v = todo.pop()!
      for (const c of touching.get(v) ?? []) {
        const missing = c.gap - (c.b.x - c.a.x)
        if (missing <= 1e-6) continue
        const other = c.a === v ? c.b : c.a
        if (group.has(other) || !borders.has(other)) {
          for (const [w, x] of before) w.x = x
          return false
        }
        move(other, other.x + (other === c.b ? missing : -missing))
        todo.push(other)
      }
    }
    return true
  }
  const off = (l: Link) => l.b.x - (l.a.x + l.d)
  const inOrder = [...links].sort((p, q) => Number(q.single) - Number(p.single) || Math.abs(off(p)) - Math.abs(off(q)))
  for (const l of inOrder) {
    const dx = off(l)
    if (Math.abs(dx) > l.reach) continue
    const [ga, gb] = [groupOf(l.a), groupOf(l.b)]
    if (ga === gb) continue
    if (Math.abs(dx) > 1e-9 && !(ga.size <= gb.size ? tryShift(ga, dx) || tryShift(gb, -dx) : tryShift(gb, -dx) || tryShift(ga, dx))) continue
    const merged = new Set([...ga, ...gb])
    for (const v of merged) together.set(v, merged)
  }
}

// ---- lines between two ranks ----------------------------------------------------------------

/** Give each sideways run between two ranks its own height, so different arrows don't lie on top of each other. */
function horizontalRuns(segments: Segment[]): { track: Map<Segment, number>; count: number } {
  // Arrows leaving the same spot share a run.
  const groups = new Map<string, { segs: Segment[]; from: number; min: number; max: number }>()
  const ids = new Map<Item, number>()
  for (const s of segments) {
    const from = s.a.x + s.aOff
    const to = s.b.x + s.bOff
    if (Math.abs(from - to) < 0.5) continue
    if (!ids.has(s.a)) ids.set(s.a, ids.size)
    const key = `${ids.get(s.a)}:${s.aOff}`
    const g = groups.get(key) ?? { segs: [], from, min: from, max: from }
    g.segs.push(s)
    g.min = Math.min(g.min, to)
    g.max = Math.max(g.max, to)
    groups.set(key, g)
  }
  const waiting = [...groups.values()].sort((a, b) => a.min - b.min)
  type Run = (typeof waiting)[number]
  // `first` drops down where `second` comes from above: `second` has to turn off higher up.
  const mustBeAbove = (upper: Run, lower: Run) => lower.segs.some((s) => Math.abs(s.b.x + s.bOff - upper.from) < 8)
  const placed = new Map<Run, number>()
  while (waiting.length) {
    let k = waiting.findIndex((g) => !waiting.some((o) => o !== g && mustBeAbove(o, g)))
    if (k < 0) k = 0
    const [g] = waiting.splice(k, 1)
    let t = 0
    for (const [o, at] of placed) if (mustBeAbove(o, g)) t = Math.max(t, at + 1)
    while ([...placed].some(([o, at]) => at === t && o.min < g.max + 8 && g.min < o.max + 8)) t++
    placed.set(g, t)
  }
  const track = new Map<Segment, number>()
  for (const [g, t] of placed) for (const s of g.segs) track.set(s, t)
  return { track, count: placed.size ? Math.max(...placed.values()) + 1 : 0 }
}

// ---- small geometry --------------------------------------------------------------------------

/** Cut off the part of a right-angle line that's inside a box it starts in. */
function leaveBox(pts: Pt[], box: { x: number; y: number; width: number; height: number }): Pt[] {
  const inside = ([x, y]: Pt) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
  for (let k = 1; k < pts.length; k++) {
    if (inside(pts[k])) continue
    const clamp = ([x, y]: Pt): Pt => [Math.min(box.x + box.width, Math.max(box.x, x)), Math.min(box.y + box.height, Math.max(box.y, y))]
    return [clamp(pts[k]), ...pts.slice(k)]
  }
  return pts
}

/** How far along a polyline (0..1) the point nearest to `p` is. */
export function positionAlong(pts: Pt[], p: Pt): number {
  let total = 0
  let best = Infinity
  let at = 0
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]
    const [bx, by] = pts[k]
    const len = Math.hypot(bx - ax, by - ay)
    if (len < 1e-9) continue
    const t = Math.min(1, Math.max(0, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / (len * len)))
    const d = Math.hypot(ax + (bx - ax) * t - p[0], ay + (by - ay) * t - p[1])
    if (d < best - 1e-9) {
      best = d
      at = total + len * t
    }
    total += len
  }
  return total ? at / total : 0.5
}
