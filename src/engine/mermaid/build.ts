import { nodeFontSize, nodeHeightForLines, nodeTextWidth, NODE_PAD, sidePoint, STICKY_DEFAULT, wrapText, type Pt } from '../flow'
import { newId } from '../id'
import type { ConnectorItem, NodeItem, NodeShape, SceneItem, ShapeItem, TextItem } from '../types'
import type { Graph, GraphNode, GraphShape, StyleProps } from './graph'
import { layoutGraph } from './layout'

/** Turns a parsed graph into ordinary items: flowchart boxes, attached arrows, group outlines. */

/** What the browser knows and this pure code doesn't. */
export interface Tools {
  /** Width of one line of text. */
  measure(text: string, fontSize: number, bold?: boolean): number
  /** Any CSS color as #rrggbb (transparency blended onto white), or null if it isn't one. */
  toHex(color: string): string | null
}

export const INK = '#1e1e1e'
export const GROUP_COLOR = '#868e96'
export const SIZE = 4
export const LINE_HEIGHT = 1.25
const MAX_TEXT = 200
const TITLE_FONT = 14

const NODE_KIND: Record<GraphShape, NodeShape> = {
  process: 'process',
  bar: 'process',
  decision: 'decision',
  terminal: 'terminal',
  circle: 'terminal',
  start: 'terminal',
  end: 'terminal',
  note: 'sticky',
}

/** A box just big enough for its text. */
export function boxSize(shape: GraphShape, text: string, tools: Tools): { width: number; height: number } {
  if (shape === 'start' || shape === 'end') return { width: 24, height: 24 }
  if (shape === 'bar') return { width: 90, height: 8 }
  const kind = NODE_KIND[shape]
  const fs = nodeFontSize(SIZE)
  const measure = (s: string) => tools.measure(s, fs)
  const lines = wrapText(text, shape === 'decision' ? 130 : MAX_TEXT, measure)
  // A little slack, so rounding never wraps a line that just fits.
  const tw = Math.max(...lines.map(measure)) + 4
  const heightFor = (width: number, height: number) =>
    nodeHeightForLines(kind, wrapText(text, nodeTextWidth({ shape: kind, width, height }), measure).length, fs, LINE_HEIGHT)
  if (shape === 'circle') {
    const side = Math.ceil(Math.max(56, (tw + NODE_PAD * 2) / 0.6, heightFor(1e6, 0)))
    return { width: side, height: side }
  }
  if (shape === 'decision') {
    const width = Math.ceil(Math.max(90, (tw + NODE_PAD * 2) / 0.58))
    return { width, height: Math.ceil(Math.max(64, heightFor(width, 0))) }
  }
  const height = Math.ceil(Math.max(44, nodeHeightForLines(kind, lines.length, fs, LINE_HEIGHT)))
  const width = Math.ceil(Math.max(80, tw + NODE_PAD * 2 + (shape === 'terminal' ? height * 0.4 : 0)))
  return { width, height }
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** A box has one color for its border and text, so it must be readable on the fill: text color first, then border color. */
export function boxColors(style: StyleProps, tools: Tools): { color: string; fill?: string } {
  const hex = (key: string) => (style[key] && style[key] !== 'none' ? tools.toHex(style[key]) : null)
  const fill = hex('fill') ?? hex('background') ?? undefined
  const paper = fill ?? '#ffffff'
  const color = [hex('color'), hex('stroke'), INK, '#ffffff'].find((c) => c && contrast(c, paper) >= 3) ?? INK
  return { color, ...(fill ? { fill } : {}) }
}

export function makeNode(shape: GraphShape, text: string, x: number, y: number, size: { width: number; height: number }, style: StyleProps, tools: Tools): NodeItem {
  const base: NodeItem = { id: newId(), type: 'node', shape: NODE_KIND[shape], x, y, ...size, text, size: SIZE, ...boxColors(style, tools) }
  if (shape === 'start' || shape === 'bar') return { ...base, color: INK, fill: INK }
  if (shape === 'end') return { ...base, size: 20, color: INK, fill: '#ffffff' }
  if (shape === 'note') return { ...base, fill: base.fill ?? STICKY_DEFAULT }
  return base
}

export function labelSize(text: string, tools: Tools, size = SIZE): { labelWidth: number; labelHeight: number } {
  if (!text) return { labelWidth: 0, labelHeight: 0 }
  const fs = Math.round(nodeFontSize(size) * 0.85) // = labelFontSize
  const lines = text.split('\n')
  return { labelWidth: Math.max(...lines.map((l) => tools.measure(l, fs))), labelHeight: lines.length * fs * LINE_HEIGHT }
}

export function makeText(text: string, x: number, y: number, fontSize: number, tools: Tools, opts: { bold?: boolean; color?: string } = {}): TextItem {
  const lines = text.split('\n')
  return {
    id: newId(),
    type: 'text',
    color: opts.color ?? INK,
    x,
    y,
    text,
    fontSize,
    ...(opts.bold ? { bold: true } : {}),
    width: Math.max(...lines.map((l) => tools.measure(l, fontSize, opts.bold))),
    height: lines.length * fontSize * LINE_HEIGHT,
  }
}

/** A title above everything else. */
export function withTitle(title: string, items: SceneItem[], left: number, top: number, tools: Tools): SceneItem[] {
  return title ? [...items, makeText(title, left, top - 48, 24, tools, { bold: true })] : items
}

export function buildGraph(graph: Graph, tools: Tools): SceneItem[] {
  const sizes = new Map(graph.nodes.map((n) => [n.id, boxSize(n.shape, n.label, tools)]))
  const titleWidth = (label: string) => (label ? Math.max(...label.split('\n').map((l) => tools.measure(l, TITLE_FONT, true))) : 0)
  // Wrap long arrow labels so they don't push everything apart.
  const labels = graph.edges.map((e) => (e.label ? wrapText(e.label, 160, (s) => tools.measure(s, 12)).join('\n') : ''))
  const layout = layoutGraph(
    // A fork/join bar lies across the flow.
    graph.nodes.map((n) => {
      const s = sizes.get(n.id)!
      if (n.shape === 'bar' && (graph.dir === 'LR' || graph.dir === 'RL')) sizes.set(n.id, { width: s.height, height: s.width })
      return { id: n.id, parent: n.parent, ...sizes.get(n.id)! }
    }),
    graph.edges.map((e, i) => ({ from: e.from, to: e.to, minLen: e.minLen, ...labelSize(labels[i], tools) })),
    graph.groups.map((g) => ({ id: g.id, parent: g.parent, titleWidth: titleWidth(g.label), titleHeight: g.label ? g.label.split('\n').length * TITLE_FONT * LINE_HEIGHT : 0 })),
    graph.dir,
  )

  const nodes = new Map<string, NodeItem>()
  for (const n of graph.nodes as GraphNode[]) {
    const p = layout.nodes.get(n.id)!
    nodes.set(n.id, makeNode(n.shape, n.label, p.x, p.y, sizes.get(n.id)!, n.style, tools))
  }

  const groups: SceneItem[] = []
  for (const g of graph.groups) {
    const r = layout.groups.get(g.id)!
    const look = boxColors(g.style, tools)
    const color = g.style.stroke || g.style.color ? look.color : GROUP_COLOR
    const outline: ShapeItem = {
      id: newId(), type: 'shape', shape: 'rect', color, size: 1, x1: r.x, y1: r.y, x2: r.x + r.width, y2: r.y + r.height,
      ...(look.fill ? { fill: look.fill } : {}),
    }
    groups.push(outline)
    if (g.label) groups.push(makeText(g.label, r.x + 12, r.y + 10, TITLE_FONT, tools, { bold: true, color: look.fill ? look.color : '#495057' }))
  }

  const arrows: ConnectorItem[] = []
  graph.edges.forEach((e, i) => {
    if (e.hidden) return
    const from = nodes.get(e.from)
    const to = nodes.get(e.to)
    const route = layout.edges[i]
    const stroke = e.style.stroke ? tools.toHex(e.style.stroke) : null
    const size = e.thick ? SIZE * 2 : SIZE
    const base = {
      id: newId(),
      type: 'connector' as const,
      color: stroke ?? INK,
      size,
      routing: 'elbow' as const,
      label: labels[i],
      ...labelSize(labels[i], tools, size),
      startHead: e.startHead,
      endHead: e.endHead,
      ...(e.dashed ? { dashed: true } : {}),
    }
    if (route) {
      const points = route.points
      const free = ([x, y]: Pt) => ({ x, y })
      arrows.push({
        ...base,
        from: from && route.fromSide ? { nodeId: from.id, side: route.fromSide } : free(points[0]),
        to: to && route.toSide ? { nodeId: to.id, side: route.toSide } : free(points[points.length - 1]),
        points,
        laidOut: { labelAt: route.labelAt },
      })
    } else {
      // Side by side with nothing worked out: straight across, on the automatic route.
      const place = (id: string, node?: NodeItem) => node ?? { ...layout.groups.get(id)!, id: '' }
      const [a, b] = [place(e.from, from), place(e.to, to)]
      const right = a.x <= b.x
      const [sa, sb] = right ? (['right', 'left'] as const) : (['left', 'right'] as const)
      const end = (n: NodeItem | undefined, box: typeof a, side: 'left' | 'right') =>
        n ? { nodeId: n.id, side } : { x: box.x + (side === 'right' ? box.width : 0), y: box.y + box.height / 2 }
      const at = (box: typeof a, side: 'left' | 'right') => sidePoint(box as NodeItem, side)
      arrows.push({ ...base, from: end(from, a, sa), to: end(to, b, sb), points: [at(a, sa), at(b, sb)] })
    }
  })

  const items = [...groups, ...arrows, ...nodes.values()]
  const boxes = [...layout.groups.values(), ...nodes.values()]
  return withTitle(graph.title, items, Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y)), tools)
}
