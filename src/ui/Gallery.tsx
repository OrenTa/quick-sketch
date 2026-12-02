import { useEffect, useState } from 'react'
import type { SketchSummary } from '../storage/db'
import type { SketchManager } from '../storage/sketches'
import { useSketchStore } from '../storage/sketches'
import { EditableName } from './EditableName'
import { CloseIcon, EditIcon, OpenFileIcon, PlusIcon, TrashIcon } from './icons'

interface Props {
  manager: SketchManager
  onOpenFile(): void
}

export function Gallery({ manager, onOpenFile }: Props) {
  const summaries = useSketchStore((s) => s.summaries)
  const currentId = useSketchStore((s) => s.current?.id)
  const close = () => useSketchStore.getState().setGalleryOpen(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="gallery-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="gallery" role="dialog" aria-label="Sketches">
        <header>
          <h2>Sketches</h2>
          <button className="text-btn open-file-btn welcome-btn" title="Open a fresh copy of the Welcome sketch" onClick={() => void manager.openWelcome()}>
            <span>👋 Welcome tour</span>
          </button>
          <button className="text-btn open-file-btn" title="Open a sketch file (⌘⇧O)" onClick={onOpenFile}>
            <OpenFileIcon />
            <span>Open file…</span>
          </button>
          <button className="icon-btn" title="Close (Esc)" onClick={close}>
            <CloseIcon />
          </button>
        </header>
        <div className="gallery-grid">
          <button className="card new-card" onClick={() => void manager.createNew()}>
            <div className="thumb">
              <PlusIcon />
            </div>
            <div className="card-name">New sketch</div>
          </button>
          {summaries.map((s) => (
            <SketchCard key={s.id} summary={s} isCurrent={s.id === currentId} manager={manager} />
          ))}
        </div>
      </div>
    </div>
  )
}

function SketchCard({ summary, isCurrent, manager }: { summary: SketchSummary; isCurrent: boolean; manager: SketchManager }) {
  const [renaming, setRenaming] = useState(false)
  const url = useObjectUrl(summary.thumbnail)

  const remove = () => {
    if (window.confirm(`Delete "${summary.name}"? This can't be undone.`)) void manager.remove(summary.id)
  }

  return (
    <div className={`card ${isCurrent ? 'current' : ''}`}>
      <button className="thumb" title={`Open ${summary.name}`} onClick={() => void manager.open(summary.id)}>
        {url ? <img src={url} alt="" /> : <span className="empty">Empty</span>}
        {isCurrent && <span className="badge">Open</span>}
      </button>
      <div className="card-meta">
        <EditableName
          className="card-name"
          value={summary.name}
          editing={renaming}
          onEditingChange={setRenaming}
          onRename={(name) => void manager.rename(summary.id, name)}
        />
        <div className="card-actions">
          <button className="icon-btn" title="Rename" onClick={() => setRenaming(true)}>
            <EditIcon />
          </button>
          <button className="icon-btn danger" title="Delete" onClick={remove}>
            <TrashIcon />
          </button>
        </div>
      </div>
      <div className="card-time">{timeAgo(summary.updatedAt)}</div>
    </div>
  )
}

function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

function timeAgo(ts: number): string {
  const sec = Math.round((ts - Date.now()) / 1000)
  if (Math.abs(sec) < 45) return 'just now'
  const min = Math.round(sec / 60)
  if (Math.abs(min) < 60) return rtf.format(min, 'minute')
  const hr = Math.round(min / 60)
  if (Math.abs(hr) < 24) return rtf.format(hr, 'hour')
  const day = Math.round(hr / 24)
  if (Math.abs(day) < 7) return rtf.format(day, 'day')
  return new Date(ts).toLocaleDateString()
}
