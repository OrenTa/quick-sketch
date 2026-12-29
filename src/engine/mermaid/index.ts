import { measurer, measureText } from '../draw'
import type { SceneItem } from '../types'
import { buildGraph, type Tools } from './build'
import { buildSequence } from './buildSequence'
import { MermaidError, cleanLabel } from './graph'
import { parseFlow } from './parseFlow'
import { parseSequence } from './parseSequence'
import { parseState } from './parseState'

export { MermaidError } from './graph'

export type MermaidKind = 'flow' | 'state' | 'sequence' | 'unsupported'

/** Big enough for any real diagram; much bigger ones would freeze the page while they're laid out. */
const MAX_PARTS = 600

const UNSUPPORTED =
  /^(classDiagram(-v2)?|erDiagram|gantt|pie|mindmap|journey|gitGraph|timeline|quadrantChart|requirementDiagram|kanban|C4(Context|Container|Component|Dynamic|Deployment)|zenuml|(xychart|sankey|block|packet|architecture|radar|treemap)(-beta)?)(\s*:?\s*$|\s+(title|showData|TB|LR|BT)\b)/

export interface MermaidSource {
  kind: MermaidKind
  /** The code without fences, front matter, comments' leftovers. */
  code: string
  title: string
  /** First word, for messages. */
  name: string
}

/** Is this text Mermaid code (possibly inside a Markdown ``` block)? Null when it's ordinary text. */
export function detectMermaid(text: string): MermaidSource | null {
  let code = text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/^\ufeff/, '')
  const fenced = /(?:^|\n)[ \t]*(?:```+|~~~+|:::)[ \t]*mermaid[^\n]*\n([\s\S]*?)(?:\n[ \t]*(?:```|~~~|:::)|$)/.exec(code) ?? /^\s*```[ \t]*\n([\s\S]*?)\n\s*```\s*$/.exec(code)
  if (fenced) code = fenced[1]
  let title = ''
  const front = /^\s*---[ \t]*\n([\s\S]*?)\n[ \t]*---[ \t]*(?:\n|$)/.exec(code)
  if (front) {
    title = cleanLabel(/^\s*title\s*:\s*(.+)$/m.exec(front[1])?.[1] ?? '')
    code = code.slice(front[0].length)
  }
  code = code.replace(/%%\{[\s\S]*?\}%%/g, '').replace(/^(?:\s*(?:%%[^\n]*)?\n)+/, '').trim()
  const first = code.split('\n')[0].trim()
  const kind: MermaidKind | null = /^(flowchart(-elk)?|graph)(\s+(TB|TD|BT|LR|RL|[<>^v]))?\s*(;|%%|$)/i.test(first)
    ? 'flow'
    : /^stateDiagram(-v2)?\s*$/.test(first)
      ? 'state'
      : /^sequenceDiagram\s*;?\s*$/.test(first)
        ? 'sequence'
        : UNSUPPORTED.test(first)
          ? 'unsupported'
          : null
  return kind && { kind, code, title, name: first.split(/[\s:]/)[0] }
}

/** The items for a diagram, with explicit tools (tests pass fake ones). Throws MermaidError with a message for the user. */
export function convertMermaid(source: MermaidSource, tools: Tools): SceneItem[] {
  if (source.kind === 'unsupported') {
    throw new MermaidError(`"${source.name}" diagrams aren't supported yet — flowcharts, state and sequence diagrams are`)
  }
  if (source.kind === 'sequence') {
    const seq = parseSequence(source.code)
    if (!seq.participants.length) throw new MermaidError('The diagram is empty')
    if (seq.participants.length + seq.steps.length > MAX_PARTS * 2) throw new MermaidError('This diagram is too big')
    return buildSequence({ ...seq, title: seq.title || source.title }, tools)
  }
  const graph = source.kind === 'flow' ? parseFlow(source.code) : parseState(source.code)
  if (!graph.nodes.length) throw new MermaidError('The diagram is empty')
  if (graph.nodes.length + graph.edges.length > MAX_PARTS) throw new MermaidError(`This diagram is too big (up to ${MAX_PARTS} boxes and arrows)`)
  return buildGraph({ ...graph, title: source.title }, tools)
}

let colorCtx: CanvasRenderingContext2D | null = null

const browserTools: Tools = {
  measure: (text, fontSize, bold) => (bold ? measureText(text, fontSize, true).width : measurer(fontSize)(text)),
  toHex: (color) => {
    if (!CSS.supports('color', color)) return null
    if (!colorCtx) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 1
      colorCtx = canvas.getContext('2d', { willReadFrequently: true })!
    }
    colorCtx.fillStyle = '#ffffff'
    colorCtx.fillRect(0, 0, 1, 1)
    colorCtx.fillStyle = color
    colorCtx.fillRect(0, 0, 1, 1)
    return `#${[...colorCtx.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
  },
}

export function mermaidToItems(source: MermaidSource): SceneItem[] {
  return convertMermaid(source, browserTools)
}
