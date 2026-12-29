import type { LineHead } from '../types'
import {
  cleanLabel,
  errorAt,
  normalizeGraph,
  parseDir,
  parseStyle,
  type FlowDir,
  type Graph,
  type GraphEdge,
  type GraphNode,
  type GraphShape,
  type StyleProps,
} from './graph'

/** Mermaid flowchart code (`graph TD` / `flowchart LR`) → graph. Pure. */

/** Bracket pairs, longest opener first. Several closers = any of them ends the text. */
const BRACKETS: [open: string, close: string[], shape: GraphShape][] = [
  ['(((', [')))'], 'circle'],
  ['((', ['))'], 'circle'],
  ['([', ['])'], 'terminal'],
  ['[(', [')]'], 'process'],
  ['[[', [']]'], 'process'],
  ['[/', ['/]', '\\]'], 'process'],
  ['[\\', ['\\]', '/]'], 'process'],
  ['{{', ['}}'], 'process'],
  ['{', ['}'], 'decision'],
  ['[', [']'], 'process'],
  ['(', [')'], 'process'],
  ['>', [']'], 'process'],
]

/** `A@{ shape: … }` names that aren't a plain box. */
const NAMED_SHAPES: Record<string, GraphShape> = {
  diam: 'decision', diamond: 'decision', decision: 'decision', question: 'decision',
  stadium: 'terminal', pill: 'terminal', terminal: 'terminal',
  circle: 'circle', circ: 'circle', 'dbl-circ': 'circle', 'double-circle': 'circle',
  'sm-circ': 'start', start: 'start', 'small-circle': 'start',
  'fr-circ': 'end', stop: 'end', 'framed-circle': 'end',
  fork: 'bar', join: 'bar',
}

const ID = /(?:[\p{L}\p{N}\p{M}\p{Extended_Pictographic}_$!#%'*+.?\\/]|-(?![-.>])|=(?![=>]))+/uy
const HEAD: Record<string, LineHead> = { '<': 'triangle', '>': 'triangle', x: 'bar', o: 'dot' }

type Link = Omit<GraphEdge, 'from' | 'to' | 'style'>

export function parseFlow(code: string): Graph {
  const header = /^\s*(?:flowchart|graph)(?:-elk)?\b[ \t]*(TB|TD|BT|LR|RL|[<>^v])?/i.exec(code)
  const arrows: Record<string, FlowDir> = { '>': 'LR', '<': 'RL', '^': 'BT', v: 'TB' }
  const d = header?.[1] ?? ''
  const graph: Graph = { dir: arrows[d] ?? parseDir(d), title: '', nodes: [], edges: [], groups: [] }

  const nodes = new Map<string, GraphNode>()
  const classes = new Map<string, StyleProps>()
  const nodeClasses = new Map<string, string[]>()
  const styles = new Map<string, StyleProps>()
  const linkStyles: [which: number[] | 'default', style: StyleProps][] = []
  /** Open subgraphs, each with the nodes mentioned directly in it. */
  const open: { id: string; mentioned: Set<string> }[] = []

  let i = header?.[0].length ?? 0
  const lineNo = () => code.slice(0, i).split('\n').length
  const fail = () => errorAt(lineNo(), code.slice(i).split('\n')[0] || code.slice(0, i).trimEnd().split('\n').pop()!)
  const match = (re: RegExp): RegExpExecArray | null => {
    const sticky = new RegExp(re.source, re.flags.includes('y') ? re.flags : `${re.flags}y`)
    sticky.lastIndex = i
    const m = sticky.exec(code)
    if (m) i = sticky.lastIndex
    return m
  }
  const spaces = () => match(/[ \t]*/)

  const mention = (id: string): GraphNode => {
    let n = nodes.get(id)
    if (!n) nodes.set(id, (n = { id, label: id, shape: 'process', parent: null, style: {} }))
    open[open.length - 1]?.mentioned.add(id)
    return n
  }
  const addClass = (id: string, names: string) => nodeClasses.set(id, [...(nodeClasses.get(id) ?? []), ...names.split(',').map((s) => s.trim())])

  /** Text up to a closing bracket; null when these brackets don't fit here. */
  const bracketText = (opener: string, closers: string[]): string | null => {
    const start = i + opener.length
    const quoted = /\s*"([^"]*)"\s*/y
    quoted.lastIndex = start
    const q = quoted.exec(code)
    if (q) {
      const closer = closers.find((c) => code.startsWith(c, quoted.lastIndex))
      if (closer) {
        i = quoted.lastIndex + closer.length
        return `"${q[1]}"`
      }
    }
    const eol = code.indexOf('\n', start)
    const line = code.slice(start, eol < 0 ? undefined : eol)
    let end = -1
    let closer = ''
    if (opener.length === 1 && opener !== '>') {
      // Single brackets may contain balanced ones: A(call foo(bar)).
      let depth = 1
      for (let k = 0; k < line.length && end < 0; k++) {
        if (line[k] === opener) depth++
        else if (line[k] === closers[0] && --depth === 0) end = k
      }
      closer = closers[0]
    }
    if (end < 0) {
      for (const c of closers) {
        const at = line.indexOf(c)
        if (at >= 0 && (end < 0 || at < end)) [end, closer] = [at, c]
      }
    }
    if (end < 0) return null
    i = start + end + closer.length
    return line.slice(0, end)
  }

  const vertex = (): string | null => {
    const m = match(ID)
    if (!m) return null
    const id = m[0]
    const node = mention(id)
    const at = i
    spaces()
    if (at !== i && !/[[({]/.test(code[i] ?? '')) i = at
    for (const [opener, closers, shape] of BRACKETS) {
      if (!code.startsWith(opener, i)) continue
      const text = bracketText(opener, closers)
      if (text === null) continue
      node.label = cleanLabel(text)
      node.shape = shape
      break
    }
    const props = match(/@\{([^}]*)\}/)
    if (props) {
      const shape = /\bshape\s*:\s*"?([\w-]+)/.exec(props[1])?.[1]
      const label = /\blabel\s*:\s*(?:"([^"]*)"|'([^']*)'|([^,\n]+))/.exec(props[1])
      if (shape) node.shape = NAMED_SHAPES[shape] ?? 'process'
      if (label) node.label = cleanLabel(label[1] ?? label[2] ?? label[3])
      if ((node.shape === 'start' || node.shape === 'end' || node.shape === 'bar') && !label) node.label = ''
    }
    const cls = match(/:::(\w+(?:-\w+)*(?:,\w+(?:-\w+)*)*)/)
    if (cls) addClass(id, cls[1])
    return id
  }

  /** `A & B & C` */
  const group = (): string[] | null => {
    const first = vertex()
    if (first === null) return null
    const ids = [first]
    while (match(/[ \t]*&\s*/)) {
      const next = vertex()
      if (next === null) throw fail()
      ids.push(next)
    }
    return ids
  }

  const link = (): Link | null => {
    match(/[\w-]+@(?=[-=<~xo])/) // edge id
    const make = (start: string, end: string, minLen: number, extra: Partial<Link> = {}): Link => ({
      label: '',
      dashed: false,
      thick: false,
      hidden: false,
      startHead: HEAD[start] ?? 'none',
      endHead: HEAD[end] ?? 'none',
      minLen: Math.max(1, minLen),
      ...extra,
    })
    // `-->` and `---` have length 1; the last character is matched on its own.
    const solidLen = (dashes: string) => dashes.length - 1
    let out: Link | null = null
    let m = match(/~~~+/)
    if (m) out = make('', '', m[0].length - 2, { hidden: true })
    else if ((m = match(/([xo<]?)(--+)([-xo>])/))) out = make(m[1], m[3], solidLen(m[2]))
    else if ((m = match(/([xo<]?)(==+)([=xo>])/))) out = make(m[1], m[3], solidLen(m[2]), { thick: true })
    else if ((m = match(/([xo<]?)-(\.+)-([xo>]?)/))) out = make(m[1], m[3], m[2].length, { dashed: true })
    else {
      // Text inside the arrow: `-- text -->`, `== text ==>`, `-. text .->`.
      const text = '\\s*("[^"]*"|[^\\n]*?)\\s*'
      if ((m = match(new RegExp(`([xo<]?)--${text}(--+)([-xo>])`)))) out = make(m[1], m[4], solidLen(m[3]), { label: cleanLabel(m[2]) })
      else if ((m = match(new RegExp(`([xo<]?)==${text}(==+)([=xo>])`)))) out = make(m[1], m[4], solidLen(m[3]), { label: cleanLabel(m[2]), thick: true })
      else if ((m = match(new RegExp(`([xo<]?)-\\.${text}(\\.+)-([xo>]?)`)))) out = make(m[1], m[4], m[3].length, { label: cleanLabel(m[2]), dashed: true })
    }
    if (!out) return null
    const label = match(/[ \t]*\|\s*("[^"]*"|[^|]*)\s*\|/)
    if (label) out.label = cleanLabel(label[1])
    return out
  }

  const closeGroup = () => {
    const g = open.pop()!
    // The first subgraph to finish with a node in it owns the node (so the innermost one wins).
    for (const id of g.mentioned) {
      const n = nodes.get(id)!
      n.parent ??= g.id
    }
  }

  for (;;) {
    match(/(?:[\s;]|%%[^\n]*)+/)
    if (i >= code.length) break
    let m: RegExpExecArray | null
    if ((m = match(/subgraph\b[ \t]*([^\n;]*)/))) {
      const rest = m[1].trim()
      const titled = /^([^\s["]+)\s*\[(.*)\]$/.exec(rest)
      const label = cleanLabel(titled ? titled[2] : rest)
      const id = titled ? titled[1] : label || `subgraph ${graph.groups.length + 1}`
      if (!graph.groups.some((c) => c.id === id)) graph.groups.push({ id, label, parent: open[open.length - 1]?.id ?? null, style: {} })
      open.push({ id, mentioned: new Set() })
    } else if (match(/end(?=\s|;|%%|$)/)) {
      if (!open.length) throw errorAt(lineNo(), 'end')
      closeGroup()
    } else if ((m = match(/direction[ \t]+(TB|TD|BT|LR|RL)\b/))) {
      // One direction for the whole drawing; a subgraph's own direction is not used.
      if (!open.length) graph.dir = parseDir(m[1])
    } else if ((m = match(/classDef[ \t]+([\w,-]+)[ \t]+([^\n]+)/))) {
      for (const name of m[1].split(',')) classes.set(name, { ...classes.get(name), ...parseStyle(m[2]) })
    } else if ((m = match(/class[ \t]+([^\n;]+?)[ \t]+([\w-]+)[ \t]*(?=[\n;]|$)/))) {
      for (const id of m[1].split(',')) addClass(id.trim(), m[2])
    } else if ((m = match(/style[ \t]+(\S+)[ \t]+([^\n]+)/))) {
      for (const id of m[1].split(',')) styles.set(id, { ...styles.get(id), ...parseStyle(m[2]) })
    } else if ((m = match(/linkStyle[ \t]+(default|[\d, \t]+?)[ \t]+([^\n]+)/))) {
      linkStyles.push([m[1] === 'default' ? 'default' : m[1].split(',').map(Number), parseStyle(m[2])])
    } else if (match(/accDescr\s*\{[^}]*\}|(?:click|href|accTitle|accDescr)\b[^\n]*/)) {
      // Links and accessibility texts have no place in a drawing.
    } else {
      let from = group()
      if (!from) throw fail()
      for (;;) {
        spaces()
        const at = i
        // An arrow may also start on the next line.
        if (match(/\s*\n\s*(?=--|==|-\.|~~~|<-|<=)/) === null) i = at
        const l = link()
        if (!l) {
          i = at
          break
        }
        match(/\s*/)
        const to = group()
        if (!to) throw fail()
        for (const a of from) for (const b of to) graph.edges.push({ ...l, from: a, to: b, style: {} })
        from = to
      }
      spaces()
      if (i < code.length && !/[\n\r;]/.test(code[i]) && !code.startsWith('%%', i)) throw fail()
    }
  }
  while (open.length) closeGroup()

  const styleOf = (id: string, base: StyleProps): StyleProps =>
    Object.assign({}, base, ...(nodeClasses.get(id) ?? []).map((c) => classes.get(c)), styles.get(id))
  const groupIds = new Set(graph.groups.map((c) => c.id))
  graph.nodes = [...nodes.values()].filter((n) => !groupIds.has(n.id)).map((n) => ({ ...n, style: styleOf(n.id, classes.get('default') ?? {}) }))
  graph.groups = graph.groups.map((c) => ({ ...c, style: styleOf(c.id, {}) }))
  for (const [which, style] of linkStyles) {
    graph.edges.forEach((e, k) => {
      if (which === 'default' || which.includes(k)) e.style = { ...e.style, ...style }
    })
  }
  return normalizeGraph(graph)
}
