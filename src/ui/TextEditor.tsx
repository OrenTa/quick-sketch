import { useLayoutEffect, useRef, useState } from 'react'
import { LINE_HEIGHT, cssFont, measureText } from '../engine/draw'
import type { TextEditState } from '../engine/Engine'

interface Props {
  edit: TextEditState
  onCommit(text: string): void
}

/**
 * A transparent textarea laid exactly over where the text will render on the canvas.
 * It grows with its content. Blur, Esc or ⌘Enter commits.
 */
export function TextEditor({ edit, onCommit }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(edit.text)
  const done = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current!
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  const commit = () => {
    if (done.current) return
    done.current = true
    onCommit(ref.current?.value ?? value)
  }

  // Size the box from the same measurement the canvas uses, plus room for the caret.
  const m = measureText(value || ' ', edit.fontSize)
  const z = edit.zoom

  return (
    <textarea
      ref={ref}
      className="text-editor"
      value={value}
      spellCheck={false}
      wrap="off"
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          commit()
        }
      }}
      style={{
        left: edit.screenX,
        top: edit.screenY,
        width: (m.width + edit.fontSize) * z,
        height: m.height * z,
        font: cssFont(edit.fontSize * z),
        lineHeight: LINE_HEIGHT,
        color: edit.color,
      }}
    />
  )
}
