import { STICKY_PALETTE, useAppStore } from '../store'
import { keepCanvasFocus } from './ToolBar'

/** Sticky-note tool options: the paper color of the next note. */
export function StickyBar() {
  const color = useAppStore((s) => s.stickyColor)
  const setColor = useAppStore((s) => s.setStickyColor)
  return (
    <div className="bar ball-bar" onPointerDown={keepCanvasFocus}>
      <span className="ball-bar-label">Note color</span>
      {STICKY_PALETTE.map((p) => (
        <button key={p.value} className={`swatch ${color === p.value ? 'active' : ''}`} title={p.name} onClick={() => setColor(p.value)}>
          <span style={{ background: p.value }} />
        </button>
      ))}
    </div>
  )
}
