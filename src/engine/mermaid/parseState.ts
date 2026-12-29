import { cleanLabel, errorAt, normalizeGraph, parseDir, parseStyle, type Graph, type GraphNode, type StyleProps } from './graph'

/** Mermaid state diagram code (`stateDiagram-v2`) → graph. Pure. */
export function parseState(code: string): Graph {
  const graph: Graph = { dir: 'TB', title: '', nodes: [], edges: [], groups: [] }
  const nodes = new Map<string, GraphNode>()
  const labels = new Map<string, string>()
  const classes = new Map<string, StyleProps>()
  const styles = new Map<string, StyleProps>()
  const scopes: string[] = []
  const scope = () => scopes[scopes.length - 1] ?? null

  const state = (id: string): GraphNode => {
    let n = nodes.get(id)
    if (!n) nodes.set(id, (n = { id, label: id, shape: 'process', parent: scope(), style: {} }))
    return n
  }
  /** `[*]` is the start dot on the left of an arrow and the end dot on the right, one of each per scope. */
  const end = (raw: string, which: 'start' | 'end'): string => {
    const [name, cls] = raw.trim().split(':::')
    if (name !== '[*]') {
      state(name)
      if (cls) applyClass(name, cls)
      return name
    }
    const id = `[*] ${which} ${scope() ?? ''}`
    const n = state(id)
    n.shape = which
    n.label = ''
    return id
  }
  const pendingClasses: [string, string][] = []
  const applyClass = (id: string, cls: string) => pendingClasses.push([id, cls])
  const edge = (from: string, to: string, label: string, plain = false) =>
    graph.edges.push({ from, to, label, dashed: plain, thick: false, hidden: false, startHead: 'none', endHead: plain ? 'none' : 'triangle', minLen: 1, style: {} })
  const note = (target: string, text: string) => {
    state(target)
    const id = `note ${nodes.size}`
    nodes.set(id, { id, label: cleanLabel(text), shape: 'note', parent: nodes.get(target)!.parent, style: {} })
    edge(target, id, '', true)
  }

  const lines = code.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/%%.*$/, '').trim().replace(/;$/, '')
    let m: RegExpExecArray | null
    if (!line || /^stateDiagram/.test(line) || /^-{2,}$/.test(line) || /^(hide empty|scale|accTitle|accDescr|click)\b/.test(line)) continue
    if (line === '}') {
      if (!scopes.length) throw errorAt(i + 1, line)
      scopes.pop()
    } else if ((m = /^direction\s+(TB|TD|BT|LR|RL)$/.exec(line))) {
      if (!scopes.length) graph.dir = parseDir(m[1])
    } else if ((m = /^classDef\s+([\w,-]+)\s+(.+)$/.exec(line))) {
      for (const name of m[1].split(',')) classes.set(name, parseStyle(m[2]))
    } else if ((m = /^class\s+(.+?)\s+([\w-]+)$/.exec(line))) {
      for (const id of m[1].split(',')) applyClass(id.trim(), m[2])
    } else if ((m = /^style\s+(\S+)\s+(.+)$/.exec(line))) {
      styles.set(m[1], parseStyle(m[2]))
    } else if ((m = /^note\s+(?:left|right)\s+of\s+([^\s:]+)\s*(?::\s*(.*))?$/i.exec(line))) {
      if (m[2] !== undefined) note(m[1], m[2])
      else {
        const text: string[] = []
        while (++i < lines.length && !/^\s*end note\s*$/i.test(lines[i])) text.push(lines[i].trim())
        note(m[1], text.join('\n'))
      }
    } else if ((m = /^state\s+(?:"([^"]*)"\s+as\s+)?([^\s{<"]+)\s*(<<\w+>>|\[\[\w+\]\])?\s*(\{)?\s*(\})?$/.exec(line))) {
      const [, label, id, kind, opens, closes] = m
      if (label !== undefined) labels.set(id, label)
      if (opens) {
        if (!graph.groups.some((g) => g.id === id)) graph.groups.push({ id, label: id, parent: scope(), style: {} })
        if (!closes) scopes.push(id)
      } else {
        const n = state(id)
        if (kind) {
          n.shape = /choice/.test(kind) ? 'decision' : 'bar'
          n.label = ''
        }
      }
    } else if ((m = /^(.+?)\s*-->\s*([^:]+(?::::[\w-]+)?)(?:\s*:\s*(.*))?$/.exec(line))) {
      edge(end(m[1], 'start'), end(m[2], 'end'), cleanLabel(m[3] ?? ''))
    } else if ((m = /^([^\s:]+)\s*:\s*(.+)$/.exec(line))) {
      state(m[1])
      // Several descriptions of one state are its lines of text.
      labels.set(m[1], labels.has(m[1]) ? `${labels.get(m[1])}\n${m[2]}` : m[2])
    } else if ((m = /^([^\s:]+)(?::::([\w-]+))?$/.exec(line))) {
      state(m[1])
      if (m[2]) applyClass(m[1], m[2])
    } else {
      throw errorAt(i + 1, line)
    }
  }

  for (const [id, cls] of pendingClasses) styles.set(id, { ...classes.get(cls), ...styles.get(id) })
  const finish = <T extends { id: string; label: string; style: StyleProps }>(n: T): T => ({
    ...n,
    label: labels.has(n.id) ? cleanLabel(labels.get(n.id)!) : n.label,
    style: styles.get(n.id) ?? {},
  })
  const groupIds = new Set(graph.groups.map((g) => g.id))
  graph.nodes = [...nodes.values()].filter((n) => !groupIds.has(n.id)).map(finish)
  graph.groups = graph.groups.map(finish)
  return normalizeGraph(graph)
}
