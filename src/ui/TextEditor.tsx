import { useLayoutEffect, useRef, useState } from 'react'
import { LINE_HEIGHT, cssFont, measureText } from '../engine/draw'
import { wrapText } from '../engine/flow'
import type { TextEditState } from '../engine/Engine'
import { autoBullet, backspaceMarker, enterInList, indentList, toggleList, type ListKind, type TextState } from '../engine/textList'

/** The open editor's list command (for the list buttons, which live outside the editor). */
let activeListToggle: ((kind: ListKind) => void) | null = null

/** Toggle a list on the lines being typed. False when no text is being edited. */
export function toggleListInEditor(kind: ListKind): boolean {
  if (!activeListToggle) return false
  activeListToggle(kind)
  return true
}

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
  /** Caret to restore after a list edit replaced the value. */
  const caret = useRef<{ start: number; end: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current!
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [])

  useLayoutEffect(() => {
    const c = caret.current
    if (!c || !ref.current) return
    caret.current = null
    ref.current.setSelectionRange(c.start, c.end)
  })

  const current = (): TextState => {
    const el = ref.current!
    return { text: el.value, start: el.selectionStart, end: el.selectionEnd }
  }
  const apply = (next: TextState | null): boolean => {
    if (!next) return false
    caret.current = { start: next.start, end: next.end }
    setValue(next.text)
    return true
  }

  useLayoutEffect(() => {
    const toggle = (kind: ListKind) => {
      ref.current?.focus()
      apply(toggleList(current(), kind))
    }
    activeListToggle = toggle
    return () => {
      if (activeListToggle === toggle) activeListToggle = null
    }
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
      onChange={(e) => {
        const el = e.target
        const typedSpace = (e.nativeEvent as InputEvent).data === ' '
        const next = typedSpace ? autoBullet({ text: el.value, start: el.selectionStart, end: el.selectionEnd }) : null
        if (!apply(next)) setValue(el.value)
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (onToggleBold && e.key.toLowerCase() === 'b' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault()
          onToggleBold()
          return
        }
        // ⌘⇧8 bullets, ⌘⇧7 numbers (like Google Docs).
        if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.code === 'Digit8' || e.code === 'Digit7')) {
          e.preventDefault()
          apply(toggleList(current(), e.code === 'Digit8' ? 'bullet' : 'number'))
          return
        }
        const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.nativeEvent.isComposing
        if (plain && e.key === 'Enter' && !e.shiftKey && apply(enterInList(current()))) {
          e.preventDefault()
          return
        }
        if (plain && e.key === 'Tab') {
          // Tab never leaves the editor; it indents list lines.
          e.preventDefault()
          apply(indentList(current(), e.shiftKey ? -1 : 1))
          return
        }
        if (plain && !e.shiftKey && e.key === 'Backspace' && apply(backspaceMarker(current()))) {
          e.preventDefault()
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
