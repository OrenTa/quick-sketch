import { useEffect, useRef, useState } from 'react'
import type { SceneItem } from '../engine/types'
import { useStampStore } from '../storage/stamps'
import { StampIcon } from './icons'

/** Toolbar button listing saved stamps: click one to add it to the middle of the view. */
export function StampMenu({ onInsert }: { onInsert(items: SceneItem[]): void }) {
  const [open, setOpen] = useState(false)
  const stamps = useStampStore((s) => s.stamps)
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

  return (
    <div className="menu-anchor" ref={ref}>
      <button className={open ? 'active' : ''} title="Stamps — your saved pieces, ready to add again" onClick={() => setOpen((o) => !o)}>
        <StampIcon />
      </button>
      {open && (
        <div className="menu icon-menu stamp-menu" role="menu">
          {stamps.length > 0 && (
            <div className="curves-grid">
              {stamps.map((s) => (
                <div key={s.id} className="stamp-tile">
                  <button
                    role="menuitem"
                    className="curve-tile"
                    title="Add this stamp"
                    onClick={() => {
                      onInsert(s.items)
                      setOpen(false)
                    }}
                  >
                    <img src={s.thumb} alt="" draggable={false} />
                  </button>
                  <button className="stamp-delete" title="Delete this stamp" onClick={() => useStampStore.getState().remove(s.id)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flow-menu-tip">
            {stamps.length === 0 ? 'No stamps yet. ' : ''}
            Select something you drew and press the stamp button in the selection bar to save it here. Stamps work in every sketch.
          </div>
        </div>
      )}
    </div>
  )
}
