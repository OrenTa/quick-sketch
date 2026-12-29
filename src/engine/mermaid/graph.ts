import type { LineHead } from '../types'

/** What the flowchart and state-diagram parsers produce: a plain graph, before any layout. */

export type FlowDir = 'TB' | 'BT' | 'LR' | 'RL'

/** 'start' / 'end' are the small state-diagram dots, 'bar' a fork/join, 'note' a sticky note. */
export type GraphShape = 'process' | 'decision' | 'terminal' | 'circle' | 'start' | 'end' | 'bar' | 'note'

/** CSS-like style properties (fill, stroke, color, …). */
export type StyleProps = Record<string, string>

export interface GraphNode {
  id: string
  label: string
  shape: GraphShape
  /** The group (subgraph) it sits in. */
  parent: string | null
  style: StyleProps
}

export interface GraphEdge {
  /** Node or group ids. */
  from: string
  to: string
  label: string
  dashed: boolean
  thick: boolean
  /** Only pushes things apart in the layout (`~~~`); not drawn. */
  hidden: boolean
  startHead: LineHead
  endHead: LineHead
  /** Minimum number of ranks it spans (longer arrows in the code = more). */
  minLen: number
  style: StyleProps
}

export interface GraphGroup {
  id: string
  label: string
  parent: string | null
  style: StyleProps
}

export interface Graph {
  dir: FlowDir
  title: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  groups: GraphGroup[]
}

/** The code couldn't be understood; `message` is written for the user. */
export class MermaidError extends Error {}

export function errorAt(line: number, what: string): MermaidError {
  const text = what.trim()
  return new MermaidError(`Line ${line}: can't read "${text.length > 50 ? `${text.slice(0, 50)}…` : text}"`)
}

export function parseDir(s: string): FlowDir {
  const d = s.toUpperCase()
  return d === 'LR' || d === 'RL' || d === 'BT' ? d : 'TB'
}

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ', apos: "'", semi: ';', colon: ':' }

/** Mermaid label text → plain text: quotes, <br>, HTML tags, entity codes, icons and markdown marks. */
export function cleanLabel(raw: string): string {
  let s = raw.trim()
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1).trim()
  if (s.length >= 2 && s.startsWith('`') && s.endsWith('`')) s = s.slice(1, -1).replace(/(\*\*|__)(.+?)\1/g, '$2').replace(/\*(.+?)\*/g, '$1')
  return s
    .replace(/<br\s*\/?>|\\n/gi, '\n')
    .replace(/<\/?[a-z][a-z0-9]*(\s[^<>]*)?>/gi, '')
    .replace(/\bfa[bsrl]?:fa-[\w-]+/g, '')
    .replace(/[&#](#?\w+);/g, (all, code: string) => {
      const n = Number(code.replace('#', ''))
      if (Number.isInteger(n) && n > 0 && n < 0x110000) return String.fromCodePoint(n)
      return ENTITIES[code.toLowerCase()] ?? all
    })
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .trim()
}

/** "fill:#f9f,stroke:#333" → properties. Commas inside rgb(…) don't split. */
export function parseStyle(s: string): StyleProps {
  const out: StyleProps = {}
  for (const part of s.replace(/;\s*$/, '').split(/,(?![^(]*\))/)) {
    const i = part.indexOf(':')
    if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).replace(/!important/, '').trim()
  }
  return out
}

/**
 * Tidy a parsed graph so the layout can rely on it: groups with nothing in them become boxes,
 * and arrows between a group and something inside it (which can't be drawn) are left out.
 */
export function normalizeGraph(g: Graph): Graph {
  let { nodes, groups } = g
  for (;;) {
    const used = new Set([...nodes, ...groups].map((n) => n.parent))
    const empty = groups.filter((c) => !used.has(c.id))
    if (!empty.length) break
    groups = groups.filter((c) => used.has(c.id))
    nodes = [...nodes, ...empty.map((c): GraphNode => ({ id: c.id, label: c.label, shape: 'process', parent: c.parent, style: c.style }))]
  }
  const parentOf = new Map([...nodes, ...groups].map((n) => [n.id, n.parent]))
  const inside = (id: string, group: string) => {
    for (let p = parentOf.get(id) ?? null; p; p = parentOf.get(p) ?? null) if (p === group) return true
    return false
  }
  const isGroup = new Set(groups.map((c) => c.id))
  const edges = g.edges.filter((e) => !(e.from === e.to && isGroup.has(e.from)) && !inside(e.from, e.to) && !inside(e.to, e.from))
  return { ...g, nodes, groups, edges }
}
