import { useEffect, useRef, useState } from 'react'
import { LINE_HEADS } from '../engine/heads'
import type { LineHead } from '../engine/types'
import { HeadIcon } from './icons'

const LABELS: Record<LineHead, string> = {
  none: 'Plain',
  arrow: 'Arrow',
  triangle: 'Triangle',
  bar: 'Bar',
  dot: 'Dot',
}

/** A button showing one line end (start or end) that opens a list of end styles. */
export function HeadPicker({
  which,
  value,
  onPick,
}: {
  which: 'start' | 'end'
  /** The shared head, or null when the selected lines differ. */
  value: LineHead | null
  onPick(head: LineHead): void
}) {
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

  const title = which === 'start' ? 'Line start' : 'Line end'
  return (
    <div className="menu-anchor" ref={ref}>
      <button className={`head-btn ${open ? 'active' : ''}`} title={title} onClick={() => setOpen((o) => !o)}>
        <small>{which === 'start' ? 'Start' : 'End'}</small>
        {value ? <HeadIcon kind={value} flip={which === 'start'} /> : <span className="head-mixed">…</span>}
      </button>
      {open && (
        <div className="menu head-menu" role="menu">
          {LINE_HEADS.map((h) => (
            <button
              key={h}
              role="menuitem"
              className={h === value ? 'active' : ''}
              onClick={() => {
                setOpen(false)
                onPick(h)
              }}
            >
              <HeadIcon kind={h} flip={which === 'start'} />
              <span>{LABELS[h]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
