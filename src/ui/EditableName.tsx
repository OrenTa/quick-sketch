import { useEffect, useState } from 'react'

interface Props {
  value: string
  onRename(name: string): void
  className?: string
  /** Start in edit mode (e.g. after clicking a "Rename" button). */
  editing?: boolean
  onEditingChange?(editing: boolean): void
}

/** Text that turns into an input on click. Enter or blur saves, Esc cancels. */
export function EditableName({ value, onRename, className, editing: controlled, onEditingChange }: Props) {
  const [local, setLocal] = useState(false)
  const editing = controlled ?? local
  const setEditing = (v: boolean) => (onEditingChange ? onEditingChange(v) : setLocal(v))
  const [draft, setDraft] = useState(value)

  // Start each edit from the current name.
  useEffect(() => {
    if (!editing) setDraft(value)
  }, [editing, value])

  if (!editing) {
    return (
      <button className={`name-btn ${className ?? ''}`} title="Rename" onClick={() => setEditing(true)}>
        {value}
      </button>
    )
  }

  const finish = (save: boolean) => {
    setEditing(false)
    if (save && draft.trim() && draft.trim() !== value) onRename(draft.trim())
  }

  return (
    <input
      // Focus synchronously on mount so the first keystrokes land here, not on canvas shortcuts.
      autoFocus
      onFocus={(e) => e.target.select()}
      className={`name-input ${className ?? ''}`}
      value={draft}
      maxLength={80}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
        e.stopPropagation()
      }}
    />
  )
}
