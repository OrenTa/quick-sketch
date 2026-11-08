import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../store'
import { DownloadIcon } from './icons'

interface Props {
  onExport(format: 'png' | 'jpeg', transparent: boolean): void
  onCopy(): void | Promise<void>
  /** Save the whole sketch to a file that can be opened and edited later. */
  onSaveFile(): void
  onOpenFile(): void
}

export function ExportMenu({ onExport, onCopy, onSaveFile, onOpenFile }: Props) {
  const [open, setOpen] = useState(false)
  const transparent = useAppStore((s) => s.exportTransparent)
  const setTransparent = useAppStore((s) => s.setExportTransparent)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const run = (format: 'png' | 'jpeg') => {
    setOpen(false)
    onExport(format, transparent)
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button className={`text-btn ${open ? 'active' : ''}`} title="Save or export" onClick={() => setOpen((o) => !o)}>
        <DownloadIcon />
        <span>Save</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onSaveFile()
            }}
          >
            <span>Save sketch file…</span>
            <kbd>⌥⌘S</kbd>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onOpenFile()
            }}
          >
            <span>Open sketch file…</span>
            <kbd>⌘⇧O</kbd>
          </button>
          <div className="menu-sep" />
          <button role="menuitem" onClick={() => run('png')}>
            <span>Save as PNG</span>
            <kbd>⌘S</kbd>
          </button>
          <button role="menuitem" onClick={() => run('jpeg')}>
            <span>Save as JPG</span>
            <kbd>⌘⇧S</kbd>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onCopy()
            }}
          >
            <span>Copy to clipboard</span>
            <kbd>⌘C</kbd>
          </button>
          <label className="menu-check">
            <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
            Transparent background (PNG)
          </label>
        </div>
      )}
    </div>
  )
}
