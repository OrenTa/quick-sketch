import type { Pt } from '../flow'
import { newId } from '../id'
import type { ConnectorItem, LineHead, NodeItem, SceneItem, ShapeItem } from '../types'
import { GROUP_COLOR, INK, SIZE, boxSize, labelSize, makeNode, makeText, withTitle, type Tools } from './build'
import type { Sequence, SequenceStep } from './parseSequence'

/** Turns a sequence diagram into ordinary items: boxes with dashed lifelines and arrows between them. */

const BAR = 10
const HEADER_GAP = 40
const TAG_FONT = 12

interface Block {
  top: number
  bottom: number
  depth: number
  label: string
  fill?: string
  dividers: { y: number; label: string }[]
  minX: number
  maxX: number
  /** Nesting levels inside it. */
  inner: number
}

export function buildSequence(seq: Sequence, tools: Tools): SceneItem[] {
  const people = seq.participants
  const index = new Map(people.map((p, i) => [p.id, i]))
  const sizes = people.map((p) => boxSize(p.actor ? 'terminal' : 'process', p.label, tools))
  const header = Math.max(...sizes.map((s) => s.height))
  const noteSize = (label: string) => {
    const s = boxSize('note', label, tools)
    return { width: s.width, height: Math.max(36, s.height) }
  }

  // ---- columns: wide enough for every label between them ----
  const needs: [from: number, to: number, gap: number][] = []
  for (let i = 1; i < people.length; i++) needs.push([i - 1, i, (sizes[i - 1].width + sizes[i].width) / 2 + HEADER_GAP])
  for (const s of seq.steps) {
    if (s.kind === 'message') {
      const [a, b] = [index.get(s.from)!, index.get(s.to)!].sort((p, q) => p - q)
      const { labelWidth } = labelSize(s.label, tools)
      if (a !== b) needs.push([a, b, labelWidth + 70])
      else needs.push([a, a + 1, labelWidth + 50])
    } else if (s.kind === 'note') {
      const over = s.over.map((p) => index.get(p)!)
      const [a, b] = [Math.min(...over), Math.max(...over)]
      const { width } = noteSize(s.label)
      if (s.side === 'right') needs.push([b, b + 1, width + 40])
      else if (s.side === 'left') needs.push([a - 1, a, width + 40])
      else if (a === b) needs.push([a - 1, a, width / 2 + 24], [a, a + 1, width / 2 + 24])
      else needs.push([a, b, width - 40])
    }
  }
  const x: number[] = []
  for (let i = 0; i < people.length; i++) {
    x[i] = Math.max(0, ...needs.filter(([a, b]) => b === i && a >= 0).map(([a, , gap]) => x[a] + gap))
  }

  // ---- down the page ----
  const free = ([px, py]: Pt) => ({ x: px, y: py })
  const line = (points: Pt[], opts: { label?: string; dashed?: boolean; start?: LineHead; end?: LineHead; color?: string }): ConnectorItem => ({
    id: newId(),
    type: 'connector',
    color: opts.color ?? INK,
    size: SIZE,
    from: free(points[0]),
    to: free(points[points.length - 1]),
    routing: 'straight',
    points,
    label: opts.label ?? '',
    ...labelSize(opts.label ?? '', tools),
    startHead: opts.start ?? 'none',
    endHead: opts.end ?? 'none',
    ...(opts.dashed ? { dashed: true } : {}),
    ...(points.length > 2 ? { laidOut: { labelAt: 0.5 } } : {}),
  })
  const rect = (x1: number, y1: number, x2: number, y2: number, color: string, fill?: string): ShapeItem => ({
    id: newId(), type: 'shape', shape: 'rect', color, size: 1, x1, y1, x2, y2, ...(fill ? { fill } : {}),
  })

  const messages: SceneItem[] = []
  const notes: NodeItem[] = []
  const bars: ShapeItem[] = []
  const blocks: Block[] = []
  const open: Block[] = []
  const active = new Map<number, number[]>()
  let y = header + 14
  /** The height of the last message: bars start and stop there. */
  let lastY = y

  const cover = (from: number, to: number) => {
    for (const b of open) {
      b.minX = Math.min(b.minX, from)
      b.maxX = Math.max(b.maxX, to)
    }
  }
  /** Where a line touches a participant: the edge of its activity bar if it has one. */
  const touch = (i: number, toward: number) => x[i] + (active.get(i)?.length ? (Math.sign(toward - x[i]) * BAR) / 2 : 0)
  const closeBar = (i: number) => {
    const from = active.get(i)?.pop()
    if (from === undefined) return
    const inset = (active.get(i)!.length * BAR) / 2
    bars.push(rect(x[i] - BAR / 2 + inset, from, x[i] + BAR / 2 + inset, Math.max(lastY, from + 14), GROUP_COLOR, '#e9ecef'))
  }

  const run = (s: SequenceStep, next: SequenceStep | undefined) => {
    switch (s.kind) {
      case 'message': {
        const [a, b] = [index.get(s.from)!, index.get(s.to)!]
        const { labelWidth, labelHeight } = labelSize(s.label, tools)
        const h = Math.max(20, labelHeight + 6)
        y += h / 2 + 8
        // The message that wakes someone up already points at their bar.
        const wakes = next?.kind === 'activate' && next.who === s.to && !active.get(b)?.length
        lastY = y
        const heads = { label: s.label, dashed: s.dashed, start: s.startHead, end: s.endHead }
        if (a === b) {
          const from = touch(a, Infinity)
          const out = from + Math.max(36, labelWidth / 2 + 18)
          const drop = Math.max(28, labelHeight + 14)
          messages.push(line([[from, y], [out, y], [out, y + drop], [from, y + drop]], heads))
          cover(x[a], out + labelWidth / 2)
          y += drop
          lastY = y
        } else {
          const end = touch(b, x[a]) + (wakes ? (Math.sign(x[a] - x[b]) * BAR) / 2 : 0)
          messages.push(line([[touch(a, x[b]), y], [end, y]], heads))
          cover(Math.min(x[a], x[b]), Math.max(x[a], x[b]))
        }
        y += h / 2 + 8
        break
      }
      case 'note': {
        const over = s.over.map((p) => x[index.get(p)!])
        const [l, r] = [Math.min(...over), Math.max(...over)]
        const size = noteSize(s.label)
        if (l !== r && s.side === 'over') size.width = Math.max(size.width, r - l + 40)
        const nx = s.side === 'right' ? r + 14 : s.side === 'left' ? l - 14 - size.width : (l + r) / 2 - size.width / 2
        y += 8
        notes.push(makeNode('note', s.label, nx, y, size, {}, tools))
        cover(Math.min(l, nx + 10), Math.max(r, nx + size.width - 10))
        y += size.height + 8
        lastY = y
        break
      }
      case 'activate': {
        const i = index.get(s.who)!
        active.set(i, [...(active.get(i) ?? []), lastY])
        break
      }
      case 'deactivate':
        closeBar(index.get(s.who)!)
        break
      case 'open': {
        y += 12
        const block: Block = { top: y, bottom: y, depth: open.length, label: s.fill !== undefined ? '' : `${s.block}${s.label ? `: ${s.label}` : ''}`, dividers: [], minX: Infinity, maxX: -Infinity, inner: 0 }
        if (s.fill !== undefined) block.fill = tools.toHex(s.fill) ?? '#f1f3f5'
        open.forEach((b, k) => (b.inner = Math.max(b.inner, open.length - k)))
        open.push(block)
        blocks.push(block)
        y += block.label ? 26 : 4
        break
      }
      case 'divide':
        y += 8
        open[open.length - 1]?.dividers.push({ y, label: `${s.block}${s.label ? `: ${s.label}` : ''}` })
        y += 24
        break
      case 'close': {
        const b = open.pop()
        y += 10
        if (b) b.bottom = y
        y += 8
      }
    }
  }
  seq.steps.forEach((s, i) => run(s, seq.steps[i + 1]))
  while (open.length) run({ kind: 'close' }, undefined)
  lastY = y + 4
  for (const i of active.keys()) while (active.get(i)!.length) closeBar(i)
  const bottom = y + 30

  // ---- back to front ----
  const back: SceneItem[] = []
  const frames: SceneItem[] = []
  for (const b of blocks) {
    const [minX, maxX] = b.minX <= b.maxX ? [b.minX, b.maxX] : [x[0], x[x.length - 1]]
    const grow = 26 + b.inner * 10
    const widest = Math.max(0, ...[b.label, ...b.dividers.map((d) => d.label)].map((t) => tools.measure(t, TAG_FONT, true)))
    const l = minX - grow
    const r = Math.max(maxX + grow, l + widest + 20)
    if (b.fill) {
      back.push(rect(l, b.top, r, b.bottom, b.fill, b.fill))
      continue
    }
    // Labels get a white backing, or the lifelines would run through them.
    const tag = (label: string, top: number, border: string | null) => {
      const text = makeText(label, l + 8, top + 5, TAG_FONT, tools, { bold: true, color: '#495057' })
      // Without a border of its own it stays clear of the frame's.
      frames.push(rect(border ? l : l + 2, top, l + text.width + 16, top + text.height + 8, border ?? '#ffffff', '#ffffff'), text)
    }
    frames.push(rect(l, b.top, r, b.bottom, GROUP_COLOR))
    tag(b.label, b.top, GROUP_COLOR)
    for (const d of b.dividers) {
      tag(d.label, d.y, null)
      frames.push(line([[l, d.y], [r, d.y]], { dashed: true, color: GROUP_COLOR }))
    }
  }
  const boxes = people.map((p, i) => makeNode(p.actor ? 'terminal' : 'process', p.label, x[i] - sizes[i].width / 2, header - sizes[i].height, sizes[i], {}, tools))
  const lifelines = boxes.map((box, i): ConnectorItem => ({
    ...line([[x[i], header], [x[i], bottom]], { dashed: true, color: GROUP_COLOR }),
    from: { nodeId: box.id, side: 'bottom' },
  }))
  const items = [...back, ...lifelines, ...frames, ...bars, ...messages, ...notes, ...boxes]
  return withTitle(seq.title, items, x[0] - (sizes[0]?.width ?? 0) / 2, 0, tools)
}
