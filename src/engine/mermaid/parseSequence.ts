import type { LineHead } from '../types'
import { cleanLabel, errorAt } from './graph'

/** Mermaid sequence diagram code → participants and a list of things that happen. Pure. */

export type SequenceStep =
  | { kind: 'message'; from: string; to: string; label: string; dashed: boolean; startHead: LineHead; endHead: LineHead }
  | { kind: 'note'; over: string[]; side: 'left' | 'right' | 'over'; label: string }
  | { kind: 'activate' | 'deactivate'; who: string }
  | { kind: 'open'; block: string; label: string; fill?: string }
  | { kind: 'divide'; block: string; label: string }
  | { kind: 'close' }

export interface Sequence {
  title: string
  participants: { id: string; label: string; actor: boolean }[]
  steps: SequenceStep[]
}

const ARROW = /<<-->>|<<->>|-->>|->>|--\)|-\)|--x|-x|-->|->/g

export function parseSequence(code: string): Sequence {
  const seq: Sequence = { title: '', participants: [], steps: [] }
  const known = new Map<string, Sequence['participants'][number]>()
  const who = (raw: string): string => {
    const id = raw.trim()
    if (!known.has(id)) {
      const p = { id, label: cleanLabel(id), actor: false }
      known.set(id, p)
      seq.participants.push(p)
    }
    return id
  }
  /** Open blocks; 'box' only groups participants and isn't drawn. */
  const open: string[] = []
  let number = 0
  let step = 0

  code.split('\n').forEach((raw, i) => {
    const line = raw.replace(/%%.*$/, '').trim().replace(/;$/, '')
    let m: RegExpExecArray | null
    if (!line || /^(sequenceDiagram|accTitle|accDescr|links?\b|properties\b|details\b|destroy\b)/.test(line)) return
    if ((m = /^title\s*:?\s*(.*)$/.exec(line))) seq.title = cleanLabel(m[1])
    else if ((m = /^autonumber\b\s*(off|\d+)?\s*(\d+)?/.exec(line))) {
      step = m[1] === 'off' ? 0 : Number(m[2] ?? 1)
      if (step) number = Number(m[1] ?? 1)
    } else if ((m = /^(?:create\s+)?(participant|actor)\s+(.+?)(?:@\{.*\})?(?:\s+as\s+(.+))?$/.exec(line))) {
      const p = known.get(who(m[2]))!
      p.actor = m[1] === 'actor'
      if (m[3]) p.label = cleanLabel(m[3])
    } else if ((m = /^(activate|deactivate)\s+(.+)$/.exec(line))) {
      seq.steps.push({ kind: m[1] as 'activate' | 'deactivate', who: who(m[2]) })
    } else if ((m = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.*)$/i.exec(line))) {
      const side = m[1].toLowerCase().split(' ')[0] as 'left' | 'right' | 'over'
      seq.steps.push({ kind: 'note', side, over: m[2].split(',').map(who), label: cleanLabel(m[3]) })
    } else if ((m = /^(loop|alt|opt|par|critical|break|rect|box)\b\s*(.*)$/.exec(line))) {
      open.push(m[1])
      if (m[1] === 'rect') seq.steps.push({ kind: 'open', block: 'rect', label: '', fill: m[2] })
      else if (m[1] !== 'box') seq.steps.push({ kind: 'open', block: m[1], label: cleanLabel(m[2]) })
    } else if ((m = /^(else|and|option)\b\s*(.*)$/.exec(line)) && open.length) {
      seq.steps.push({ kind: 'divide', block: m[1], label: cleanLabel(m[2]) })
    } else if (line === 'end') {
      if (!open.length) throw errorAt(i + 1, line)
      if (open.pop() !== 'box') seq.steps.push({ kind: 'close' })
    } else {
      // Names may contain dashes: prefer the arrow that has a known participant on its left.
      const head = line.split(':')[0]
      const arrows = [...head.matchAll(ARROW)].filter((a) => a.index > 0 && head.slice(a.index + a[0].length).trim())
      const arrow = arrows.find((a) => known.has(head.slice(0, a.index).trim())) ?? arrows[0]
      if (!arrow) throw errorAt(i + 1, line)
      const rest = /^\s*([+-]?)(.+)$/.exec(head.slice(arrow.index + arrow[0].length))!
      const from = who(head.slice(0, arrow.index))
      const to = who(rest[2])
      const colon = line.indexOf(':')
      const text = colon < 0 ? '' : cleanLabel(line.slice(colon + 1))
      const kind = arrow[0]
      const endHead: LineHead = kind.endsWith('>>') ? 'triangle' : kind.endsWith(')') ? 'arrow' : kind.endsWith('x') ? 'bar' : 'none'
      seq.steps.push({
        kind: 'message',
        from,
        to,
        label: step ? `${number}. ${text}`.trim() : text,
        dashed: kind.includes('--'),
        startHead: kind.startsWith('<<') ? 'triangle' : 'none',
        endHead,
      })
      number += step
      if (rest[1] === '+') seq.steps.push({ kind: 'activate', who: to })
      if (rest[1] === '-') seq.steps.push({ kind: 'deactivate', who: from })
    }
  })
  return seq
}
