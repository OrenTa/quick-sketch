import { fitNodeHeight, measureLabel, measureText } from '../engine/draw'
import { DEFAULT_NODE_SIZE, rerouteConnector } from '../engine/flow'
import { newId } from '../engine/id'
import { highlightWidth } from '../engine/strokePath'
import type { ConnectorItem, CurveItem, NodeItem, NodeShape, Point, SceneItem, ShapeItem, Side, StrokeItem, TextItem } from '../engine/types'

/**
 * The "Welcome" sketch shown on first launch (and from the gallery): a real, editable drawing
 * that explains the app by being an example of it — a flowchart, handy keys, and a little
 * marble-run playground of ramps to drop balls on.
 */

const INK = '#1e1e1e'
const GRAY = '#868e96'

function text(x: number, y: number, value: string, fontSize = 16, opts: { bold?: boolean; color?: string } = {}): TextItem {
  const bold = opts.bold ?? false
  return { id: newId(), type: 'text', color: opts.color ?? INK, x, y, text: value, fontSize, ...(bold ? { bold } : {}), ...measureText(value, fontSize, bold) }
}

function node(shape: NodeShape, cx: number, cy: number, label: string, fill?: string): NodeItem {
  const { width, height } = DEFAULT_NODE_SIZE[shape]
  return fitNodeHeight({ id: newId(), type: 'node', shape, color: INK, size: 4, x: cx - width / 2, y: cy - height / 2, width, height, text: label, ...(fill ? { fill } : {}) })
}

function connect(from: NodeItem, fromSide: Side, to: NodeItem, toSide: Side, label = ''): ConnectorItem {
  return {
    id: newId(),
    type: 'connector',
    color: INK,
    size: 4,
    from: { nodeId: from.id, side: fromSide },
    to: { nodeId: to.id, side: toSide },
    routing: 'elbow',
    points: [],
    label,
    ...measureLabel(label, 4),
  }
}

function line(x1: number, y1: number, x2: number, y2: number, color: string, size = 4): ShapeItem {
  return { id: newId(), type: 'shape', shape: 'line', color, size, x1, y1, x2, y2 }
}

export function buildWelcomeItems(): SceneItem[] {
  // ---- left: what it is, a flowchart, handy keys ----
  const title = text(-620, -370, "Welcome to Oren's Quick Sketch ✏️", 40, { bold: true })
  const intro = text(
    -620,
    -310,
    'A quick, offline sketch pad. Everything saves itself — ⌘O shows all your sketches.\nThis page is a normal sketch: move things, scribble on it, or delete it.',
  )

  const idea = node('terminal', -540, -175, 'Idea', '#fff3bf')
  const sketch = node('process', -330, -175, 'Sketch it')
  const clear = node('decision', -110, -175, 'Clear enough?')
  const share = node('terminal', -110, 0, 'Share it: ⌘C', '#d3f9d8')
  const nodes = [idea, sketch, clear, share]
  const lookup = (id: string) => nodes.find((n) => n.id === id)
  const connectors = [
    connect(idea, 'right', sketch, 'left'),
    connect(sketch, 'right', clear, 'left'),
    connect(clear, 'bottom', share, 'top', 'yes'),
    connect(clear, 'top', sketch, 'top', 'not yet'),
  ].map((c) => rerouteConnector(c, lookup))
  const flowNote = text(-620, -95, '↑ A flowchart: press F, click to add a box,\nthen drag from a box’s blue dot to connect.', 16, { color: GRAY })

  const keysTitle = text(-620, 80, 'Handy keys', 16, { bold: true })
  // A highlighter mark on the title, as an example of H.
  const keysMark: StrokeItem = {
    id: newId(),
    type: 'stroke',
    color: '#ffd43b',
    size: highlightWidth(4),
    highlight: true,
    points: Array.from({ length: 12 }, (_, i): Point => [-626 + i * 9, 91 + Math.sin(i * 0.8) * 0.8, i * 16]),
  }
  const keys = text(
    -620,
    102,
    [
      'V select · B pen · S shape pen (draw roughly, get neat shapes)',
      'L line · A arrow · R rectangle · O ellipse · T text · I fill',
      'H highlighter: a see-through marker for marking things up',
      'P laser pointer: red ink that fades, great on screen shares',
      'Two fingers / Space + drag: pan · pinch or ⌘ + scroll: zoom',
      '⌘Z undo · ⌘C copy as an image · ⇧C copy an area · ⌘S save PNG',
    ].join('\n'),
  )
  const done = text(-620, 265, 'Ready for your own? ⌘O → New sketch.\nOr press X here for a little show (⌘Z brings it all back).', 16, { color: GRAY })

  // ---- right: a playground ----
  const playTitle = text(60, -370, 'Take a break 🎮', 24, { bold: true })
  const playText = text(
    60,
    -332,
    'Press G and click just above the blue ramp to drop a ball,\nor press M and click there for a marble spout.\nTurn on 🎵 Musical lines in the Play menu to hear the ramps.',
  )
  const ramps = [
    line(70, -195, 450, -130, '#1971c2'),
    line(700, -100, 320, -55, '#e03131'),
    line(105, -5, 470, 45, '#2f9e44'),
    line(700, 80, 330, 130, '#f08c00'),
    // Bumpers at the turns (short, so they ring high).
    line(700, -175, 700, -95, '#7048e8'),
    line(105, -80, 105, 0, '#7048e8'),
    line(700, 5, 700, 85, '#7048e8'),
    // A cup at the bottom.
    line(140, 170, 140, 240, INK),
    line(140, 240, 390, 240, INK),
    line(390, 240, 390, 170, INK),
  ]
  const rose: CurveItem = {
    id: newId(),
    type: 'curve',
    family: 'rose',
    params: { n: 5, d: 1 },
    rainbow: true,
    color: INK,
    size: 4,
    cx: 560,
    cy: 265,
    rx: 80,
    ry: 80,
  }
  const curveNote = text(455, 360, '✿ Math curves draw themselves', 16, { color: GRAY })

  return [title, intro, ...nodes, ...connectors, flowNote, keysMark, keysTitle, keys, done, playTitle, playText, ...ramps, rose, curveNote]
}
