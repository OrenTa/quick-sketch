import { useEffect, useState } from 'react'
import { CloseIcon } from './icons'

const EXAMPLE = `flowchart TD
  A([Start]) --> B{Works?}
  B -->|yes| C[Ship it]
  B -->|no| D[Fix it]
  D --> B`

interface Props {
  initialCode: string
  initialError: string
  /** Add the diagram; returns what's wrong with the code, or null when it worked. */
  onAdd(code: string): string | null
  onClose(): void
}

/** Window to type or paste Mermaid code; also shown when pasted code has a mistake, so it can be fixed. */
export function MermaidDialog({ initialCode, initialError, onAdd, onClose }: Props) {
  const [code, setCode] = useState(initialCode)
  const [error, setError] = useState(initialError)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const add = () => setError(onAdd(code) ?? '')

  return (
    <div className="gallery-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gallery mermaid-dialog" role="dialog" aria-label="Diagram from Mermaid code">
        <header>
          <h2>Diagram from Mermaid code</h2>
          <button className="icon-btn" title="Close (Esc)" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <textarea
          autoFocus
          spellCheck={false}
          aria-label="Mermaid code"
          placeholder={EXAMPLE}
          value={code}
          onChange={(e) => {
            setCode(e.target.value)
            setError('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              add()
            }
          }}
        />
        <footer>
          <span className={error ? 'mermaid-error' : 'mermaid-tip'} role={error ? 'alert' : undefined}>
            {error || 'Flowcharts, state diagrams and sequence diagrams'}
          </span>
          <button className="mermaid-add" title="Add the diagram (⌘Enter)" disabled={!code.trim()} onClick={add}>
            Add diagram
          </button>
        </footer>
      </div>
    </div>
  )
}
