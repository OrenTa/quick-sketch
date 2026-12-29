import { useEffect, useRef, useState } from 'react'
import type { NodeShape } from '../engine/types'
import { useAppStore } from '../store'
import { CodeIcon, DecisionIcon, FlowIcon, ProcessIcon, TerminalIcon } from './icons'

export const NODE_SHAPES: { shape: NodeShape; label: string; hint: string; icon: () => React.JSX.Element }[] = [
  { shape: 'process', label: 'Step', hint: 'A step or process', icon: ProcessIcon },
  { shape: 'decision', label: 'Decision', hint: 'A yes / no question', icon: DecisionIcon },
  { shape: 'terminal', label: 'Start / End', hint: 'Where the flow begins or ends', icon: TerminalIcon },
]

/** Toolbar button for the Box tool (F) with a popover to pick the box shape. */
export function FlowMenu({ onMermaid }: { onMermaid(): void }) {
  const [open, setOpen] = useState(false)
  const tool = useAppStore((s) => s.tool)
  const shape = useAppStore((s) => s.nodeShape)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pick = (s: NodeShape) => {
    useAppStore.getState().setNodeShape(s)
    useAppStore.getState().setTool('node')
    setOpen(false)
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        className={tool === 'node' ? 'active' : ''}
        title="Flowchart box (F) — click for shapes"
        onClick={() => (tool === 'node' ? setOpen((o) => !o) : (useAppStore.getState().setTool('node'), setOpen(true)))}
      >
        <FlowIcon />
      </button>
      {open && (
        <div className="menu flow-menu" role="menu">
          {NODE_SHAPES.map(({ shape: s, label, hint, icon: ShapeIcon }) => (
            <button key={s} role="menuitem" className={s === shape ? 'active' : ''} onClick={() => pick(s)}>
              <ShapeIcon />
              <span className="flow-menu-text">
                <span>{label}</span>
                <small>{hint}</small>
              </span>
            </button>
          ))}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onMermaid()
            }}
          >
            <CodeIcon />
            <span className="flow-menu-text">
              <span>From Mermaid code…</span>
              <small>Or paste it on the canvas (⌘V)</small>
            </span>
          </button>
          <div className="flow-menu-tip">
            Click the canvas to add a box. Hover a box and drag from a blue dot to connect — or just click a dot to
            add the next step. Arrows drag out in a straight line (hold ⌥ to drag freely).
          </div>
        </div>
      )}
    </div>
  )
}
