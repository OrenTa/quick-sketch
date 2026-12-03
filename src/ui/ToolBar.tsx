import { BRUSH_SIZES, HIGHLIGHT_PALETTE, PALETTE, useAppStore } from '../store'
import type { CurveParams } from '../engine/curves'
import type { CurveFamily } from '../engine/types'
import { CurvesMenu } from './CurvesMenu'
import { FlowMenu } from './FlowMenu'
import { IconMenu } from './IconMenu'
import { ExportMenu } from './ExportMenu'
import type { StyleChange } from '../engine/Engine'
import type { Tool } from '../engine/types'
import { PLAY_TOOLS, PlayMenu } from './PlayMenu'
import { ArrowIcon, FillIcon, CopyAreaIcon, EllipseIcon, HighlighterIcon, EraserIcon, LaserIcon, LineIcon, PenIcon, RectIcon, ShapePenIcon, SelectIcon, TextIcon } from './icons'

const TOOLS: { tool: Tool; label: string; key: string; icon: () => React.JSX.Element }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: SelectIcon },
  { tool: 'pen', label: 'Pen — fully freehand', key: 'B', icon: PenIcon },
  { tool: 'shapepen', label: 'Shape pen — draw roughly, lines, boxes, circles, triangles and arrows snap clean', key: 'S', icon: ShapePenIcon },
  { tool: 'highlighter', label: 'Highlighter — wide see-through marker for marking up text and pictures', key: 'H', icon: HighlighterIcon },
  { tool: 'line', label: 'Line', key: 'L', icon: LineIcon },
  { tool: 'arrow', label: 'Arrow', key: 'A', icon: ArrowIcon },
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: RectIcon },
  { tool: 'ellipse', label: 'Ellipse', key: 'O', icon: EllipseIcon },
  { tool: 'text', label: 'Text', key: 'T', icon: TextIcon },
  { tool: 'fill', label: 'Fill — click inside a closed shape to color it (again to remove)', key: 'I', icon: FillIcon },
  { tool: 'eraser', label: 'Eraser', key: 'E', icon: EraserIcon },
  { tool: 'laser', label: 'Laser pointer — point things out; the red ink fades away by itself', key: 'P', icon: LaserIcon },
]

/** Tool shortcut keys (lowercase) → tool. */
export const TOOL_KEYS: Record<string, Tool> = {
  ...Object.fromEntries([...TOOLS, ...PLAY_TOOLS].map((t) => [t.key.toLowerCase(), t.tool])),
  f: 'node',
  u: 'icon',
}

interface Props {
  onExport(format: 'png' | 'jpeg', transparent: boolean): void
  /** Apply a picked color/size to the current selection (if any). */
  onStyle(change: StyleChange): void
  onCopy(): void | Promise<void>
  onCopyArea(): void
  onSaveFile(): void
  onOpenFile(): void
  capturing: boolean
  onAddCurve(family: CurveFamily, params: CurveParams, rainbow: boolean, label: string): void
  /** Gravity: drop everything on screen (or the selection) so it stacks up. */
  onDrop(): void
  /** Clear the whole drawing with a random fun animation. */
  onClear(): void
}

export function ToolBar({ onExport, onStyle, onCopy, onCopyArea, onSaveFile, onOpenFile, capturing, onAddCurve, onDrop, onClear }: Props) {
  const tool = useAppStore((s) => s.tool)
  const highlighting = tool === 'highlighter'
  const color = useAppStore((s) => (s.tool === 'highlighter' ? s.highlightColor : s.color))
  const palette: readonly { name: string; value: string }[] = highlighting ? HIGHLIGHT_PALETTE : PALETTE
  const size = useAppStore((s) => s.size)
  const { setTool, setColor, setSize } = useAppStore.getState()
  const isCustom = !palette.some((p) => p.value === color)

  return (
    <div className="bar bar-top" onPointerDown={keepCanvasFocus}>
      {TOOLS.map(({ tool: t, label, key, icon: ToolIcon }) => (
        <button key={t} className={tool === t ? 'active' : ''} title={`${label} (${key})`} onClick={() => setTool(t)}>
          <ToolIcon />
        </button>
      ))}
      <FlowMenu />
      <IconMenu />
      <CurvesMenu onAdd={onAddCurve} />
      <PlayMenu onDrop={onDrop} onClear={onClear} />

      <div className="sep" />

      {palette.map((p, i) => (
        <button
          key={p.value}
          className={`swatch ${tool !== 'eraser' && color === p.value ? 'active' : ''}`}
          title={`${p.name} (${i + 1})`}
          onClick={() => {
            setColor(p.value)
            onStyle({ color: p.value })
          }}
        >
          <span style={{ background: p.value }} />
        </button>
      ))}
      <label className={`swatch custom ${tool !== 'eraser' && isCustom ? 'active' : ''}`} title="Custom color">
        <span style={isCustom ? { background: color } : undefined} />
        <input type="color" value={color} onChange={(e) => {
            setColor(e.target.value)
            onStyle({ color: e.target.value })
          }} />
      </label>

      <div className="sep" />

      {BRUSH_SIZES.map((s) => (
        <button
          key={s.value}
          className={`size ${tool !== 'eraser' && size === s.value ? 'active' : ''}`}
          title={highlighting ? `${s.label} highlighter ([ / ])` : `${s.label} — line width ([ / ])`}
          onClick={() => {
            setSize(s.value)
            onStyle({ size: s.value })
          }}
        >
          <span style={{ width: Math.min(s.value, 18) + 2, height: Math.min(s.value, 18) + 2 }} />
        </button>
      ))}

      <div className="sep" />

      <button
        className={capturing ? 'active' : ''}
        title="Copy an area to the clipboard (⇧C)"
        onClick={onCopyArea}
      >
        <CopyAreaIcon />
      </button>
      <ExportMenu onExport={onExport} onCopy={onCopy} onSaveFile={onSaveFile} onOpenFile={onOpenFile} />
    </div>
  )
}

/** Stop toolbar buttons from taking keyboard focus (so Space still pans), but let inputs work. */
export function keepCanvasFocus(e: React.PointerEvent) {
  if (!(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLLabelElement)) e.preventDefault()
}
