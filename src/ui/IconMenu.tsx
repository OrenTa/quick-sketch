import { useEffect, useRef, useState } from 'react'
import { ICON_DEFS } from '../engine/lineIcons'
import type { IconKind } from '../engine/types'
import { useAppStore } from '../store'
import { IconToolIcon } from './icons'
import { LineIconSvg } from './LineIconSvg'

/** Toolbar button for the Icon tool (U) with a popover grid of line icons. */
export function IconMenu() {
  const [open, setOpen] = useState(false)
  const tool = useAppStore((s) => s.tool)
  const kind = useAppStore((s) => s.iconKind)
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

  const pick = (k: IconKind) => {
    useAppStore.getState().setIconKind(k)
    useAppStore.getState().setTool('icon')
    setOpen(false)
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        className={tool === 'icon' ? 'active' : ''}
        title="Icons — user, server, database… (U)"
        onClick={() => (tool === 'icon' ? setOpen((o) => !o) : (useAppStore.getState().setTool('icon'), setOpen(true)))}
      >
        <IconToolIcon />
      </button>
      {open && (
        <div className="menu icon-menu" role="menu">
          <div className="curves-grid">
            {ICON_DEFS.map((d) => (
              <button
                key={d.kind}
                role="menuitem"
                className={`curve-tile ${d.kind === kind ? 'active' : ''}`}
                title={d.label}
                onClick={() => pick(d.kind)}
              >
                <LineIconSvg kind={d.kind} />
                <span>{d.label}</span>
              </button>
            ))}
          </div>
          <div className="flow-menu-tip">Click the canvas to place an icon, or drag to size it. Pick a color first; select an icon to recolor, resize or fill it.</div>
        </div>
      )}
    </div>
  )
}
