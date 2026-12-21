import { create } from 'zustand'
import type { EngineState } from './engine/Engine'
import type { IconKind, LineRoute, NodeShape, Tool } from './engine/types'
import type { MarbleTool } from './engine/toys/marbles'

export const BRUSH_SIZES = [
  { label: 'Hairline', value: 2 },
  { label: 'Small', value: 4 },
  { label: 'Medium', value: 8 },
  { label: 'Thick', value: 12 },
  { label: 'Large', value: 16 },
  { label: 'Huge', value: 24 },
] as const

/** Text sizes (font size in world units at 100% zoom). */
export const TEXT_SIZES = [
  { label: 'S', name: 'Small', value: 16 },
  { label: 'M', name: 'Medium', value: 24 },
  { label: 'L', name: 'Large', value: 40 },
  { label: 'XL', name: 'Huge', value: 64 },
] as const

export const PALETTE = [
  { name: 'Black', value: '#1e1e1e' },
  { name: 'Red', value: '#e03131' },
  { name: 'Orange', value: '#f08c00' },
  { name: 'Green', value: '#2f9e44' },
  { name: 'Blue', value: '#1971c2' },
  { name: 'Violet', value: '#7048e8' },
  { name: 'Pink', value: '#e64980' },
  { name: 'Gray', value: '#868e96' },
] as const

/** Bright see-through marker colors for the highlighter (H). */
export const HIGHLIGHT_PALETTE = [
  { name: 'Yellow', value: '#ffd43b' },
  { name: 'Green', value: '#69db7c' },
  { name: 'Blue', value: '#4dabf7' },
  { name: 'Pink', value: '#f783ac' },
  { name: 'Orange', value: '#ffa94d' },
  { name: 'Violet', value: '#b197fc' },
] as const

/** Soft inside colors for boxes, shapes and icons (readable with dark text/lines). */
export const FILL_PALETTE = [
  { name: 'Rose', value: '#ffe3e3' },
  { name: 'Peach', value: '#ffd8a8' },
  { name: 'Lemon', value: '#fff3bf' },
  { name: 'Mint', value: '#d3f9d8' },
  { name: 'Sky', value: '#d0ebff' },
  { name: 'Lavender', value: '#e5dbff' },
  { name: 'Pink', value: '#fcc2d7' },
  { name: 'Silver', value: '#e9ecef' },
] as const

/** Paper colors for sticky notes (the first is the default). */
export const STICKY_PALETTE = [
  { name: 'Yellow', value: '#ffec99' },
  { name: 'Orange', value: '#ffd8a8' },
  { name: 'Pink', value: '#fcc2d7' },
  { name: 'Violet', value: '#e5dbff' },
  { name: 'Blue', value: '#a5d8ff' },
  { name: 'Green', value: '#b2f2bb' },
  { name: 'Gray', value: '#e9ecef' },
] as const

const STICKY_COLOR_KEY = 'quick-sketch:sticky-color'
const PENCIL_SOUND_KEY = 'quick-sketch:pencil-sound'
const BALL_BOUNCE_KEY = 'quick-sketch:ball-bounce'
const TEXT_SIZE_KEY = 'quick-sketch:text-size'
const TEXT_BOLD_KEY = 'quick-sketch:text-bold'
const MUSICAL_KEY = 'quick-sketch:musical-lines'
const HIGHLIGHT_COLOR_KEY = 'quick-sketch:highlight-color'
const SKETCHY_KEY = 'quick-sketch:sketchy'

function readHighlightColor(): string {
  try {
    return localStorage.getItem(HIGHLIGHT_COLOR_KEY) ?? HIGHLIGHT_PALETTE[0].value
  } catch {
    return HIGHLIGHT_PALETTE[0].value
  }
}

/** One-click bounciness presets for the ball tool (fraction of speed kept per bounce). */
export const BALL_BOUNCES = [
  { label: 'Clay', emoji: '🧱', value: 0.15 },
  { label: 'Tennis', emoji: '🎾', value: 0.5 },
  { label: 'Rubber', emoji: '🏀', value: 0.72 },
  { label: 'Super', emoji: '⚡', value: 0.92 },
] as const

function readNumber(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key))
    return localStorage.getItem(key) !== null && Number.isFinite(v) ? v : fallback
  } catch {
    return fallback
  }
}

function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

function writePref(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? '1' : '0')
  } catch {
    // Preference just won't persist.
  }
}

interface AppState extends EngineState {
  tool: Tool
  color: string
  size: number
  /** The highlighter keeps its own color (the toolbar swatches switch to marker colors). Remembered in this browser. */
  highlightColor: string
  /** Size and weight for new text. Remembered in this browser. */
  textSize: number
  setTextSize(v: number): void
  textBold: boolean
  setTextBold(v: boolean): void
  /** Paper color for new sticky notes. Remembered in this browser. */
  stickyColor: string
  setStickyColor(v: string): void
  /** Icon placed by the Icon tool. */
  iconKind: IconKind
  setIconKind(kind: IconKind): void
  /** Shape for new flowchart boxes. */
  nodeShape: NodeShape
  setNodeShape(shape: NodeShape): void
  /** Routing for new flowchart arrows. */
  connectorRouting: LineRoute
  setConnectorRouting(r: LineRoute): void
  /** New lines, shapes, boxes and flowchart arrows look hand-drawn. Remembered in this browser. */
  sketchy: boolean
  setSketchy(v: boolean): void
  /** Pencil sound while curves draw themselves. Remembered in this browser. */
  pencilSound: boolean
  setPencilSound(v: boolean): void
  /** Balls and marbles play a note when they hit a drawn line. Remembered in this browser. */
  musicalLines: boolean
  setMusicalLines(v: boolean): void
  /** What a click adds in the marble-run tool. */
  marbleTool: MarbleTool
  setMarbleTool(v: MarbleTool): void
  /** Bounciness of the next dropped ball. Remembered in this browser. */
  ballBounce: number
  setBallBounce(v: number): void
  /** Draw new curves in rainbow colors. */
  curveRainbow: boolean
  setCurveRainbow(v: boolean): void
  /** PNG export option; remembered for the ⌘S shortcut. */
  exportTransparent: boolean
  setExportTransparent(v: boolean): void
  setTool(tool: Tool): void
  /** Picking a color (or size) while erasing switches back to the pen; other tools are kept.
   *  With the highlighter active, the color goes to the highlighter instead. */
  setColor(color: string): void
  setSize(size: number): void
  /** Step through BRUSH_SIZES; `dir` is +1 or -1. */
  stepSize(dir: 1 | -1): void
  setEngineState(state: EngineState): void
}

export const useAppStore = create<AppState>()((set, get) => ({
  tool: 'pen',
  color: PALETTE[0].value,
  size: BRUSH_SIZES[1].value,
  highlightColor: readHighlightColor(),
  canUndo: false,
  canRedo: false,
  zoom: 1,
  selectionCount: 0,
  selectedCurve: null,
  selectionHasNodes: false,
  selectionRoute: null,
  selectionFillable: false,
  selectionHeads: null,
  selectionText: null,
  selectionImage: null,
  cropping: false,
  textSize: readNumber(TEXT_SIZE_KEY, 24),
  setTextSize: (textSize) => {
    try {
      localStorage.setItem(TEXT_SIZE_KEY, String(textSize))
    } catch {
      // Preference just won't persist.
    }
    set({ textSize })
  },
  textBold: readPref(TEXT_BOLD_KEY, false),
  setTextBold: (textBold) => {
    writePref(TEXT_BOLD_KEY, textBold)
    set({ textBold })
  },
  stickyColor: (() => {
    try {
      return localStorage.getItem(STICKY_COLOR_KEY) ?? STICKY_PALETTE[0].value
    } catch {
      return STICKY_PALETTE[0].value
    }
  })(),
  setStickyColor: (stickyColor) => {
    try {
      localStorage.setItem(STICKY_COLOR_KEY, stickyColor)
    } catch {
      // Preference just won't persist.
    }
    set({ stickyColor })
  },
  iconKind: 'user',
  setIconKind: (iconKind) => set({ iconKind }),
  nodeShape: 'process',
  setNodeShape: (nodeShape) => set({ nodeShape }),
  connectorRouting: 'elbow',
  setConnectorRouting: (connectorRouting) => set({ connectorRouting }),
  marbleTool: 'spout',
  setMarbleTool: (marbleTool) => set({ marbleTool }),
  ballBounce: readNumber(BALL_BOUNCE_KEY, 0.72),
  setBallBounce: (ballBounce) => {
    try {
      localStorage.setItem(BALL_BOUNCE_KEY, String(ballBounce))
    } catch {
      // Preference just won't persist.
    }
    set({ ballBounce })
  },
  curveRainbow: false,
  sketchy: readPref(SKETCHY_KEY, false),
  setSketchy: (sketchy) => {
    writePref(SKETCHY_KEY, sketchy)
    set({ sketchy })
  },
  pencilSound: readPref(PENCIL_SOUND_KEY, true),
  setPencilSound: (pencilSound) => {
    writePref(PENCIL_SOUND_KEY, pencilSound)
    set({ pencilSound })
  },
  setCurveRainbow: (curveRainbow) => set({ curveRainbow }),
  musicalLines: readPref(MUSICAL_KEY, false),
  setMusicalLines: (musicalLines) => {
    writePref(MUSICAL_KEY, musicalLines)
    set({ musicalLines })
  },
  exportTransparent: false,
  setExportTransparent: (exportTransparent) => set({ exportTransparent }),
  setTool: (tool) => set({ tool }),
  setColor: (color) => {
    if (get().tool === 'highlighter') {
      try {
        localStorage.setItem(HIGHLIGHT_COLOR_KEY, color)
      } catch {
        // Preference just won't persist.
      }
      set({ highlightColor: color })
    } else set({ color, tool: drawingTool(get().tool) })
  },
  setSize: (size) => set({ size, tool: drawingTool(get().tool) }),
  stepSize: (dir) => {
    const values = BRUSH_SIZES.map((s) => s.value as number)
    const idx = values.indexOf(get().size)
    const next = values[Math.max(0, Math.min(values.length - 1, (idx < 0 ? 1 : idx) + dir))]
    set({ size: next, tool: drawingTool(get().tool) })
  },
  setEngineState: (state) => set(state),
}))

function drawingTool(tool: Tool): Tool {
  return tool === 'eraser' ? 'pen' : tool
}
