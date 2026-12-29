import { BRUSH_SIZES, HIGHLIGHT_PALETTE, PALETTE, useAppStore } from '../store'
import type { CurveParams } from '../engine/curves'
import type { CurveFamily, SceneItem } from '../engine/types'
import { CurvesMenu } from './CurvesMenu'
import { FlowMenu } from './FlowMenu'
import { IconMenu } from './IconMenu'
import { StampMenu } from './StampMenu'
import { ExportMenu } from './ExportMenu'
import type { StyleChange } from '../engine/Engine'
import type { Tool } from '../engine/types'
import { PLAY_TOOLS, PlayMenu } from './PlayMenu'
import { PopoverButton, ToolGroup, type GroupTool } from './ToolGroup'
import { ArrowIcon, FillIcon, CopyAreaIcon, EllipseIcon, HighlighterIcon, EraserIcon, LaserIcon, LineIcon, PenIcon, StickyIcon, RectIcon, ShapePenIcon, SelectIcon, SketchyIcon, TextIcon } from './icons'

const TOOLS: GroupTool[] = [
  { tool: 'select', label: 'Select', key: 'V', icon: SelectIcon },
  { tool: 'pen', label: 'Pen — fully freehand', key: 'B', icon: PenIcon },
  { tool: 'shapepen', label: 'Shape pen — draw roughly, lines, boxes, circles, triangles and arrows snap clean', key: 'S', icon: ShapePenIcon },
  { tool: 'highlighter', label: 'Highlighter — wide see-through marker for marking up text and pictures', key: 'H', icon: HighlighterIcon },
  { tool: 'laser', label: 'Laser pointer — point things out; the red ink fades away by itself', key: 'P', icon: LaserIcon },
  { tool: 'line', label: 'Line', key: 'L', icon: LineIcon },
  { tool: 'arrow', label: 'Arrow', key: 'A', icon: ArrowIcon },
  { tool: 'rect', label: 'Rectangle', key: 'R', icon: RectIcon },
  { tool: 'ellipse', label: 'Ellipse', key: 'O', icon: EllipseIcon },
  { tool: 'text', label: 'Text', key: 'T', icon: TextIcon },
  { tool: 'fill', label: 'Fill — click inside a closed shape to color it (again to remove)', key: 'I', icon: FillIcon },
  { tool: 'eraser', label: 'Eraser', key: 'E', icon: EraserIcon },
]

const byTool = (...tools: Tool[]) => tools.map((t) => TOOLS.find((x) => x.tool === t)!)
/** Toolbar layout: single tools and families of tools sharing one button. */
const LAYOUT: ({ single: GroupTool } | { group: string; tools: GroupTool[] })[] = [
  { single: byTool('select')[0] },
  { group: 'Draw', tools: byTool('pen', 'shapepen', 'highlighter', 'laser') },
  ...byTool('line', 'arrow', 'rect', 'ellipse').map((t) => ({ single: t })),
  { single: byTool('text')[0] },
  { single: byTool('fill')[0] },
  { single: byTool('eraser')[0] },
]

/** Tool shortcut keys (lowercase) → tool. */
export const TOOL_KEYS: Record<string, Tool> = {
  ...Object.fromEntries([...TOOLS, ...PLAY_TOOLS].map((t) => [t.key.toLowerCase(), t.tool])),
  f: 'node',
  n: 'sticky',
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
  /** Add a saved stamp to the view. */
  onInsertStamp(items: SceneItem[]): void
  /** Open the "From Mermaid code" window. */
  onMermaid(): void
}

export function ToolBar({ onExport, onStyle, onCopy, onCopyArea, onSaveFile, onOpenFile, capturing, onAddCurve, onDrop, onClear, onInsertStamp, onMermaid }: Props) {
  const tool = useAppStore((s) => s.tool)
  const highlighting = tool === 'highlighter'
  const color = useAppStore((s) => (s.tool === 'highlighter' ? s.highlightColor : s.color))
  const palette: readonly { name: string; value: string }[] = highlighting ? HIGHLIGHT_PALETTE : PALETTE
  const size = useAppStore((s) => s.size)
  const sketchy = useAppStore((s) => s.sketchy)
  const { setTool, setColor, setSize } = useAppStore.getState()
  const isCustom = !palette.some((p) => p.value === color)

  return (
    <div className="bar bar-top" onPointerDown={keepCanvasFocus}>
      {LAYOUT.map((entry) => {
        if ('group' in entry) return <ToolGroup key={entry.group} name={entry.group} tools={entry.tools} />
        const { tool: t, label, key, icon: ToolIcon } = entry.single
        return (
          <button key={t} className={tool === t ? 'active' : ''} title={`${label} (${key})`} onClick={() => setTool(t)}>
            <ToolIcon />
          </button>
        )
      })}
      <FlowMenu onMermaid={onMermaid} />
      <button className={tool === 'sticky' ? 'active' : ''} title="Sticky note — click to add one and type (N)" onClick={() => setTool('sticky')}>
        <StickyIcon />
      </button>
      <IconMenu />
      <StampMenu onInsert={onInsertStamp} />
      <CurvesMenu onAdd={onAddCurve} />
      <PlayMenu onDrop={onDrop} onClear={onClear} />

      <div className="sep" />

      <PopoverButton
        title={highlighting ? 'Highlighter color (1–9)' : 'Color (1–9)'}
        face={<span className="color-face" style={{ background: color }} />}
        className="color-menu"
      >
        {(close) => (
          <>
            <div className="color-grid">
              {palette.map((p, i) => (
                <button
                  key={p.value}
                  className={`swatch ${color === p.value ? 'active' : ''}`}
                  title={`${p.name} (${i + 1})`}
                  onClick={() => {
                    setColor(p.value)
                    onStyle({ color: p.value })
                    close()
                  }}
                >
                  <span style={{ background: p.value }} />
                </button>
              ))}
              <label className={`swatch custom ${isCustom ? 'active' : ''}`} title="Custom color">
                <span style={isCustom ? { background: color } : undefined} />
                <input type="color" value={color} onChange={(e) => {
                    setColor(e.target.value)
                    onStyle({ color: e.target.value })
                  }} />
              </label>
            </div>
          </>
        )}
      </PopoverButton>

      <PopoverButton
        title={highlighting ? 'Highlighter width ([ / ])' : 'Line width ([ / ])'}
        face={<span className="size-face"><span style={{ width: Math.min(size, 18) + 2, height: Math.min(size, 18) + 2 }} /></span>}
        className="size-menu"
      >
        {(close) =>
          BRUSH_SIZES.map((s) => (
            <button
              key={s.value}
              className={size === s.value ? 'active' : ''}
              title={highlighting ? `${s.label} highlighter` : `${s.label} line`}
              onClick={() => {
                setSize(s.value)
                onStyle({ size: s.value })
                close()
              }}
            >
              <span className="size-face">
                <span style={{ width: Math.min(s.value, 18) + 2, height: Math.min(s.value, 18) + 2 }} />
              </span>
              <span className="tool-menu-label">{s.label}</span>
            </button>
          ))
        }
      </PopoverButton>

      <button
        className={sketchy ? 'active' : ''}
        title={`Hand-drawn look ${sketchy ? 'on' : 'off'} — lines, shapes and boxes look sketched by hand (⇧H)`}
        onClick={() => {
          useAppStore.getState().setSketchy(!sketchy)
          onStyle({ sketchy: !sketchy })
        }}
      >
        <SketchyIcon />
      </button>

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
