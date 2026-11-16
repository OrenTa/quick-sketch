import { BRUSH_SIZES, PALETTE, useAppStore } from '../store'
import type { CurveParams } from '../engine/curves'
import type { CurveFamily } from '../engine/types'
import { CurvesMenu } from './CurvesMenu'
import { FlowMenu } from './FlowMenu'
import { IconMenu } from './IconMenu'
import { ExportMenu } from './ExportMenu'
import type { StyleChange } from '../engine/Engine'
import type { Tool } from '../engine/types'
import { ArrowIcon, BallIcon, CannonIcon, PaddleIcon, ClearIcon, DropIcon, FillIcon, CopyAreaIcon, EllipseIcon, EraserIcon, LineIcon, PenIcon, RectIcon, ShapePenIcon, SelectIcon, TextIcon } from './icons'

const TOOLS: { tool: Tool; label: string; key: string; icon: () => React.JSX.Element }[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: SelectIcon },
  { tool: 'pen', label: 'Pen — fully freehand', key: 'B', icon: PenIcon },
  { tool: 'shapepen', label: 'Shape pen — draw roughly, lines, boxes, circles, triangles and arrows snap clean', key: 'S', icon: ShapePenIcon },
  { tool: 'line', label: 'Line', key: 'L', icon: LineIcon },
  { tool: 'arrow', label: 'Arrow', key: 'A', icon: ArrowIcon },
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: RectIcon },
  { tool: 'ellipse', label: 'Ellipse', key: 'O', icon: EllipseIcon },
  { tool: 'text', label: 'Text', key: 'T', icon: TextIcon },
  { tool: 'fill', label: 'Fill — click inside a closed shape to color it (again to remove)', key: 'I', icon: FillIcon },
  { tool: 'ball', label: 'Bouncy ball — click to drop, drag to throw', key: 'G', icon: BallIcon },
  { tool: 'cannon', label: 'Cannon — place it, drag from it to aim, click it to fire', key: 'K', icon: CannonIcon },
  { tool: 'paddle', label: 'Paddle game — move with the mouse or ← →, Space launches the ball to pop your drawing', key: 'J', icon: PaddleIcon },
  { tool: 'eraser', label: 'Eraser', key: 'E', icon: EraserIcon },
]

/** Tool shortcut keys (lowercase) → tool. */
export const TOOL_KEYS: Record<string, Tool> = {
  ...Object.fromEntries(TOOLS.map((t) => [t.key.toLowerCase(), t.tool])),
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
  const color = useAppStore((s) => s.color)
  const size = useAppStore((s) => s.size)
  const { setTool, setColor, setSize } = useAppStore.getState()
  const isCustom = !PALETTE.some((p) => p.value === color)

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
      <button title="Gravity — drop everything on screen (or the selection) so it stacks up (D)" onClick={onDrop}>
        <DropIcon />
      </button>
      <button title="Clear screen — wipes the drawing in a surprise way; ⌘Z brings it back (X)" onClick={onClear}>
        <ClearIcon />
      </button>

      <div className="sep" />

      {PALETTE.map((p, i) => (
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
          title={`${s.label} — line width & text size ([ / ])`}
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
