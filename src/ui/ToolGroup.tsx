import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Tool } from '../engine/types'
import { useAppStore } from '../store'

/** Open/close state for a toolbar popover: closes on a click outside or Esc. */
export function usePopover() {
  const [open, setOpen] = useState(false)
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
  return { open, setOpen, ref }
}

export interface GroupTool {
  tool: Tool
  label: string
  key: string
  icon: () => React.JSX.Element
}

/**
 * One toolbar button for a family of tools (e.g. pen / shape pen / highlighter). It shows the
 * family's current (or last used) tool; a click picks that tool and opens the list of the others.
 */
export function ToolGroup({ name, tools }: { name: string; tools: readonly GroupTool[] }) {
  const tool = useAppStore((s) => s.tool)
  const [last, setLast] = useState<Tool>(tools[0].tool)
  const { open, setOpen, ref } = usePopover()
  const inGroup = tools.some((t) => t.tool === tool)
  useEffect(() => {
    if (inGroup) setLast(tool)
  }, [tool, inGroup])
  const shown = tools.find((t) => t.tool === (inGroup ? tool : last)) ?? tools[0]
  const ShownIcon = shown.icon
  const pick = (t: Tool) => {
    useAppStore.getState().setTool(t)
    setOpen(false)
  }
  return (
    <div className="menu-anchor" ref={ref}>
      <button
        className={`group-btn ${inGroup ? 'active' : ''}`}
        title={`${name}: ${shown.label.split(' — ')[0]} (${shown.key}) — click for more`}
        onClick={() => {
          if (!inGroup) useAppStore.getState().setTool(shown.tool)
          setOpen((o) => !o)
        }}
      >
        <ShownIcon />
        <span className="group-corner" aria-hidden />
      </button>
      {open && (
        <div className="menu tool-menu" role="menu">
          {tools.map(({ tool: t, label, key, icon: ToolIcon }) => (
            <button key={t} role="menuitem" className={t === tool ? 'active' : ''} title={label} onClick={() => pick(t)}>
              <ToolIcon />
              <span className="tool-menu-label">{label.split(' — ')[0]}</span>
              <kbd>{key}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** A toolbar button that opens a small panel (colors, line widths). */
export function PopoverButton({
  title,
  face,
  active,
  className = '',
  children,
}: {
  title: string
  face: ReactNode
  active?: boolean
  className?: string
  children: (close: () => void) => ReactNode
}) {
  const { open, setOpen, ref } = usePopover()
  return (
    <div className="menu-anchor" ref={ref}>
      <button className={`group-btn ${active || open ? 'active' : ''}`} title={title} onClick={() => setOpen((o) => !o)}>
        {face}
        <span className="group-corner" aria-hidden />
      </button>
      {open && <div className={`menu pick-menu ${className}`}>{children(() => setOpen(false))}</div>}
    </div>
  )
}
