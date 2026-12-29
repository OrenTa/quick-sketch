import { describe, expect, it } from 'vitest'
import { cloneItems } from '../clone'
import { rerouteConnector, sidePoint, type Pt } from '../flow'
import type { ConnectorItem, NodeItem, SceneItem, ShapeItem } from '../types'
import { convertMermaid, detectMermaid } from './index'
import type { Tools } from './build'
import { parseFlow } from './parseFlow'
import { parseSequence } from './parseSequence'
import { parseState } from './parseState'

const NAMED: Record<string, string> = { pink: '#ffc0cb', red: '#ff0000' }
const tools: Tools = {
  measure: (s, fs) => s.length * fs * 0.55,
  toHex: (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? `#${[...c.slice(1)].map((h) => h + h).join('')}` : (NAMED[c] ?? null)),
}
const convert = (code: string) => convertMermaid(detectMermaid(code)!, tools)
const boxes = (items: SceneItem[]) => items.filter((i): i is NodeItem => i.type === 'node')
const arrows = (items: SceneItem[]) => items.filter((i): i is ConnectorItem => i.type === 'connector')
const box = (items: SceneItem[], text: string) => boxes(items).find((n) => n.text === text)!

describe('detecting Mermaid', () => {
  it('knows code from ordinary text', () => {
    expect(detectMermaid('flowchart TD\nA-->B')?.kind).toBe('flow')
    expect(detectMermaid('graph LR; A-->B')?.kind).toBe('flow')
    expect(detectMermaid('sequenceDiagram\nA->>B: hi')?.kind).toBe('sequence')
    expect(detectMermaid('stateDiagram-v2\n[*] --> A')?.kind).toBe('state')
    expect(detectMermaid('erDiagram\nA ||--o{ B : has')?.kind).toBe('unsupported')
    expect(detectMermaid('graph paper is nice')).toBeNull()
    expect(detectMermaid('pie is tasty')).toBeNull()
    expect(detectMermaid('')).toBeNull()
  })
  it('unwraps Markdown fences, front matter, directives and comments', () => {
    const s = detectMermaid('Here:\n```mermaid\n---\ntitle: My flow\n---\n%%{init: {"theme":"dark"}}%%\n%% note\ngraph TD\nA-->B\n```\nDone')!
    expect(s).toMatchObject({ kind: 'flow', title: 'My flow', code: 'graph TD\nA-->B' })
  })
})

describe('flowchart code', () => {
  it('reads shapes, labels and chains', () => {
    const g = parseFlow('flowchart LR\nA[Box] --> B{Really?} -->|yes| C([Done])\nB -- no --> D((Dot)); D-.->A\nE["a (quoted) [text]<br/>two"] ==> F(call foo(bar))')
    expect(g.dir).toBe('LR')
    expect(g.nodes.map((n) => [n.label, n.shape])).toEqual([
      ['Box', 'process'], ['Really?', 'decision'], ['Done', 'terminal'], ['Dot', 'circle'], ['a (quoted) [text]\ntwo', 'process'], ['call foo(bar)', 'process'],
    ])
    expect(g.edges.map((e) => [e.from, e.to, e.label])).toEqual([['A', 'B', ''], ['B', 'C', 'yes'], ['B', 'D', 'no'], ['D', 'A', ''], ['E', 'F', '']])
    expect(g.edges[3].dashed).toBe(true)
    expect(g.edges[4].thick).toBe(true)
  })
  it('reads every kind of arrow', () => {
    const one = (arrow: string) => parseFlow(`graph TD\nA ${arrow} B`).edges[0]
    expect(one('---')).toMatchObject({ startHead: 'none', endHead: 'none', minLen: 1 })
    expect(one('--->')).toMatchObject({ endHead: 'triangle', minLen: 2 })
    expect(one('<-->')).toMatchObject({ startHead: 'triangle', endHead: 'triangle' })
    expect(one('--x')).toMatchObject({ endHead: 'bar' })
    expect(one('o--o')).toMatchObject({ startHead: 'dot', endHead: 'dot' })
    expect(one('~~~')).toMatchObject({ hidden: true })
    expect(one('-. maybe .->')).toMatchObject({ dashed: true, label: 'maybe' })
    expect(one('== sure ==>')).toMatchObject({ thick: true, label: 'sure' })
    expect(one('e1@-->')).toMatchObject({ endHead: 'triangle' })
  })
  it('handles &, no spaces, dashes in names and later labels', () => {
    const g = parseFlow('graph TD\nA & B-->my-node & D\nmy-node[Named later]')
    expect(g.edges.map((e) => `${e.from}>${e.to}`)).toEqual(['A>my-node', 'A>D', 'B>my-node', 'B>D'])
    expect(g.nodes.find((n) => n.id === 'my-node')!.label).toBe('Named later')
  })
  it('nests subgraphs; the innermost owns a box; empty ones become boxes', () => {
    const g = parseFlow('graph TD\nsubgraph one [Outer]\n subgraph two\n  A-->B\n end\n A-->C\nend\nsubgraph lonely\nend\none-->D')
    const parent = Object.fromEntries(g.nodes.map((n) => [n.id, n.parent]))
    expect(parent).toEqual({ A: 'two', B: 'two', C: 'one', D: null, lonely: null })
    expect(g.groups).toMatchObject([{ id: 'one', label: 'Outer', parent: null }, { id: 'two', parent: 'one' }])
  })
  it('applies classes and styles', () => {
    const g = parseFlow('graph TD\nclassDef hot fill:#f00,stroke:#333\nA:::hot-->B\nclass B hot\nstyle B fill:#0f0\nlinkStyle 0 stroke:red')
    expect(g.nodes[0].style).toEqual({ fill: '#f00', stroke: '#333' })
    expect(g.nodes[1].style.fill).toBe('#0f0')
    expect(g.edges[0].style.stroke).toBe('red')
  })
  it('says which line is wrong', () => {
    expect(() => parseFlow('graph TD\nA-->B\nC[oops --> D')).toThrow(/Line 3/)
    expect(() => parseFlow('graph TD\nA-->')).toThrow(/Line 2/)
  })
})

/** Does a right-angle route run through the inside of a box? */
function cuts(pts: Pt[], n: { x: number; y: number; width: number; height: number }): boolean {
  return pts.slice(1).some(([bx, by], i) => {
    const [ax, ay] = pts[i]
    return Math.max(ax, bx) > n.x + 1 && Math.min(ax, bx) < n.x + n.width - 1 && Math.max(ay, by) > n.y + 1 && Math.min(ay, by) < n.y + n.height - 1
  })
}

function checkDrawing(items: SceneItem[]): void {
  const nodes = boxes(items)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  for (const [i, a] of nodes.entries())
    for (const b of nodes.slice(i + 1))
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.text} overlaps ${b.text}`).toBe(true)
  for (const c of arrows(items)) {
    for (const p of c.points) expect(p.every(Number.isFinite)).toBe(true)
    c.points.slice(1).forEach((p, i) => expect(Math.min(Math.abs(p[0] - c.points[i][0]), Math.abs(p[1] - c.points[i][1]))).toBeLessThan(1e-6))
    for (const n of nodes) expect(cuts(c.points, n), `${c.label || 'arrow'} cuts through ${n.text}`).toBe(false)
    // The stored route is what the attached ends give, so nothing jumps when it's re-routed.
    if ('nodeId' in c.from) expect(Math.hypot(...(sidePoint(byId.get(c.from.nodeId)!, c.from.side).map((v, k) => v - c.points[0][k]) as Pt))).toBeLessThan(1e-6)
    if (c.laidOut) expect(rerouteConnector(c, (id) => byId.get(id)).laidOut).toBeTruthy()
  }
}

const SAMPLES: Record<string, string> = {
  loop: 'graph TD\nA([Start])-->B{Works?}\nB-->|yes|C[Ship it]\nB-->|no|D[Fix it]\nD-->B\nA-->C\nD-->D',
  groups: 'flowchart DIR\nU[User]-->web\nsubgraph web [Frontend]\n P[Page]-->Q[Store]\nend\nsubgraph back [Backend services layer]\n subgraph data [Data]\n  DB[(Postgres)]\n  R[(Redis)]\n end\n API-->DB & R\nend\nQ-->|REST|API\nAPI-->|events|U\nback-->L[Logs]\nX-->DB',
  busy: `graph DIR\n${Array.from({ length: 24 }, (_, i) => `N${i}[Step ${i}]-->N${(i * 7 + 3) % 24}\nN${i}-->|e${i}|N${(i * 5 + 1) % 24}`).join('\n')}`,
  apart: 'graph DIR\nA-->B-->C-->D\nA-->D\nA--->C\nX-->Y\nY-->X\nZ',
}

describe('diagram layout', () => {
  for (const [name, code] of Object.entries(SAMPLES)) {
    for (const dir of ['TD', 'LR', 'BT', 'RL']) {
      it(`${name} ${dir}: no overlaps, arrows go around boxes and stay attached`, () => checkDrawing(convert(code.replace('DIR', dir))))
    }
  }
  it('flows the asked way', () => {
    const down = convert('graph TD\nA-->B')
    expect(box(down, 'B').y).toBeGreaterThan(box(down, 'A').y + 40)
    const left = convert('graph RL\nA-->B')
    expect(box(left, 'B').x).toBeLessThan(box(left, 'A').x - 40)
    // A chain is a dead straight line.
    const chain = convert('graph LR\nA[a]-->B[much longer text]-->C[c]')
    expect(arrows(chain).every((c) => c.points.length === 2)).toBe(true)
  })
  it('groups hold exactly their own boxes', () => {
    for (const dir of ['TD', 'LR', 'BT', 'RL']) {
      const items = convert(SAMPLES.groups.replace('DIR', dir))
      const rects = items.filter((i): i is ShapeItem => i.type === 'shape')
      const inside = rects.map((r) => boxes(items).filter((n) => n.x >= r.x1 && n.y >= r.y1 && n.x + n.width <= r.x2 && n.y + n.height <= r.y2).map((n) => n.text).sort())
      expect(inside).toEqual([['Page', 'Store'], ['API', 'Postgres', 'Redis'], ['Postgres', 'Redis']])
      const touching = rects.map((r) => boxes(items).filter((n) => n.x < r.x2 && n.x + n.width > r.x1 && n.y < r.y2 && n.y + n.height > r.y1).length)
      expect(touching).toEqual([2, 3, 2])
    }
  })
  it('keeps colors readable', () => {
    const items = convert('graph TD\nA\nB\nC\nstyle A fill:#000\nstyle B fill:#fff,stroke:#eee\nstyle C fill:pink,color:#c00000')
    expect(box(items, 'A')).toMatchObject({ fill: '#000000', color: '#ffffff' })
    expect(box(items, 'B').color).toBe('#1e1e1e')
    expect(box(items, 'C')).toMatchObject({ fill: '#ffc0cb', color: '#c00000' })
  })
})

it('lays out a big diagram quickly', () => {
  const code = `graph TD\n${Array.from({ length: 200 }, (_, i) => `N${i + 1}-->N${Math.floor((i + 1) / 2)}\n${i % 5 ? '' : `N${i}-->|x|N${(i * 7) % 200}`}`).join('\n')}`
  const start = performance.now()
  const items = convert(code)
  const ms = performance.now() - start
  checkDrawing(items)
  expect(ms).toBeLessThan(5000)
})

describe('laid-out arrows', () => {
  const items = convert(SAMPLES.loop)
  const bent = arrows(items).find((c) => c.points.length > 4)!
  it('keep their route when everything moves or is copied', () => {
    const copy = arrows(cloneItems(items, 100, 50))[arrows(items).indexOf(bent)]
    expect(copy.laidOut).toEqual(bent.laidOut)
    expect(copy.points[2][0]).toBeCloseTo(bent.points[2][0] + 100)
  })
  it('go back to the automatic route when one box moves', () => {
    const nodes = new Map(boxes(items).map((n) => [n.id, n]))
    const id = (bent.from as { nodeId: string }).nodeId
    const next = rerouteConnector(bent, (n) => (n === id ? { ...nodes.get(n)!, x: nodes.get(n)!.x + 70 } : nodes.get(n)))
    expect(next.laidOut).toBeUndefined()
    expect(next.points[0][0]).toBeCloseTo(bent.points[0][0] + 70)
  })
})

describe('state diagrams', () => {
  const code = 'stateDiagram-v2\n[*] --> Idle\nIdle --> Run : go: now\nRun : Running hard\nstate Run2 {\n [*] --> X\n X --> [*]\n}\nstate c <<choice>>\nRun --> c\nc --> Run2\nRun2 --> [*]\nnote right of Idle : waiting\nnote left of X\n two\n lines\nend note'
  it('reads states, start/end dots, composites and notes', () => {
    const g = parseState(code)
    expect(g.nodes.filter((n) => n.shape === 'start').map((n) => n.parent)).toEqual([null, 'Run2'])
    expect(g.nodes.filter((n) => n.shape === 'end')).toHaveLength(2)
    expect(g.nodes.find((n) => n.id === 'Run')!.label).toBe('Running hard')
    expect(g.nodes.filter((n) => n.shape === 'note').map((n) => n.label)).toEqual(['waiting', 'two\nlines'])
    expect(g.edges[1].label).toBe('go: now')
  })
  it('draws them', () => checkDrawing(convert(code)))
})

describe('sequence diagrams', () => {
  const code = 'sequenceDiagram\nautonumber\nactor U as User\nparticipant my-api as API\nU->>+my-api: GET /x: y\nloop Every minute\n my-api->>my-api: check\n alt ok\n my-api-->>U: 200\n else bad\n my-api--xU: 500\n end\nend\nmy-api-->>-U: bye\nNote over U,my-api: The end\nmy-api-)Q: async'
  it('reads participants, arrows and blocks', () => {
    const s = parseSequence(code)
    expect(s.participants.map((p) => [p.id, p.label, p.actor])).toEqual([['U', 'User', true], ['my-api', 'API', false], ['Q', 'Q', false]])
    const m = s.steps.filter((x) => x.kind === 'message')
    expect(m.map((x) => x.label)).toEqual(['1. GET /x: y', '2. check', '3. 200', '4. 500', '5. bye', '6. async'])
    expect(m.map((x) => x.endHead)).toEqual(['triangle', 'triangle', 'triangle', 'bar', 'triangle', 'arrow'])
    expect(m[2].dashed).toBe(true)
    expect(s.steps.map((x) => x.kind).filter((k) => k !== 'message')).toEqual(['activate', 'open', 'open', 'divide', 'close', 'close', 'deactivate', 'note'])
  })
  it('messages go down the page and labels fit between lifelines', () => {
    const items = convert(code)
    const msgs = arrows(items).filter((c) => /^\d/.test(c.label))
    const ys = msgs.map((c) => c.points[0][1])
    expect([...ys].sort((a, b) => a - b)).toEqual(ys)
    for (const c of msgs) if (c.points.length === 2) expect(Math.abs(c.points[1][0] - c.points[0][0])).toBeGreaterThan(c.labelWidth + 20)
  })
  it('says which line is wrong', () => expect(() => parseSequence('sequenceDiagram\nA->>B: x\nhello there')).toThrow(/Line 3/))
})

it('explains what is not supported', () => {
  expect(() => convert('classDiagram\nA <|-- B')).toThrow(/classDiagram/)
  expect(() => convert('graph TD')).toThrow(/empty/)
})
