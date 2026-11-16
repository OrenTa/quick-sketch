import { useLayoutEffect, useRef, useState } from 'react'
import { LINE_HEIGHT, cssFont, measureText } from '../engine/draw'
import { wrapText } from '../engine/flow'
import type { TextEditState } from '../engine/Engine'

/** Lines the canvas will show for wrapped box text (same wrapping as drawing). */
let measureCtx: CanvasRenderingContext2D | null = null
function wrappedLineCount(text: string, width: number, fontSize: number): number {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = cssFont(fontSize)
  return wrapText(text, width, (s) => measureCtx!.measureText(s).width).length
}

interface Props {
  edit: TextEditState
  onCommit(text: string): void
  /** ⌘B */
  onToggleBold?(): void
}

/**
 * A transparent textarea laid exactly over where the text will render on the canvas.
 * It grows with its content. Blur, Esc or ⌘Enter commits.
 */
export function TextEditor({ edit, onCommit, onToggleBold }: Props) {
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
  const m = measureText(value || ' ', edit.fontSize, edit.bold)
  const z = edit.zoom
  const centered = edit.align === 'center'
  // Box text wraps at the box's text width; the textarea wraps the same way (same font, same width).
  const lineCount = edit.wrapWidth ? wrappedLineCount(value, edit.wrapWidth, edit.fontSize) : null
  const width = (edit.wrapWidth ?? m.width + edit.fontSize) * z
  const height = (lineCount !== null ? Math.max(1, lineCount) * edit.fontSize * LINE_HEIGHT : m.height) * z

  return (
    <textarea
      ref={ref}
      className="text-editor"
      value={value}
      spellCheck={false}
      wrap={edit.wrapWidth ? 'soft' : 'off'}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (onToggleBold && e.key.toLowerCase() === 'b' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          onToggleBold()
          return
        }
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          commit()
        }
      }}
      style={{
        left: centered ? edit.screenX - width / 2 : edit.screenX,
        top: centered ? edit.screenY - height / 2 : edit.screenY,
        width,
        height,
        font: cssFont(edit.fontSize * z, edit.bold),
        lineHeight: LINE_HEIGHT,
        color: edit.color,
        textAlign: centered ? 'center' : 'left',
        whiteSpace: edit.wrapWidth ? 'pre-wrap' : 'pre',
        background: centered && !edit.wrapWidth ? '#ffffff' : 'transparent',
      }}
    />
  )
}
