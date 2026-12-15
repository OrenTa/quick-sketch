import type { Engine, TextEditState } from '../engine/Engine'
import { TEXT_SIZES, useAppStore } from '../store'
import { keepCanvasFocus } from './ToolBar'
import type { ListKind } from '../engine/textList'
import { toggleListInEditor } from './TextEditor'
import { BulletListIcon, NumberListIcon } from './icons'

/**
 * Text size + Bold buttons. Picking one restyles the selected text / the text being typed,
 * and becomes the style for new text.
 */
export function TextStyleButtons({
  engine,
  fontSize,
  bold,
  list,
}: {
  engine: Engine
  fontSize: number | null
  bold: boolean | null
  /** Active list kind of the selected text; undefined while typing (no active state shown). */
  list?: ListKind | null
}) {
  const pickSize = (value: number) => {
    useAppStore.getState().setTextSize(value)
    engine.setTextStyle({ fontSize: value })
  }
  const toggleBold = () => {
    const next = !bold
    useAppStore.getState().setTextBold(next)
    engine.setTextStyle({ bold: next })
  }
  const toggleList = (kind: ListKind) => {
    if (!toggleListInEditor(kind)) engine.setTextList(kind)
  }
  return (
    <>
      <span className="selection-count">Text</span>
      {TEXT_SIZES.map(({ label, name, value }) => (
        <button
          key={value}
          className={`text-btn${fontSize === value ? ' active' : ''}`}
          title={`${name} text`}
          onClick={() => pickSize(value)}
        >
          {label}
        </button>
      ))}
      <button className={`text-btn bold-btn${bold ? ' active' : ''}`} title="Bold (⌘B while typing)" onClick={toggleBold}>
        B
      </button>
      <button className={list === 'bullet' ? 'active' : ''} title="Bullet list (⌘⇧8)" onClick={() => toggleList('bullet')}>
        <BulletListIcon />
      </button>
      <button className={list === 'number' ? 'active' : ''} title="Numbered list (⌘⇧7)" onClick={() => toggleList('number')}>
        <NumberListIcon />
      </button>
    </>
  )
}

/** Text tool options (bottom bar): size and weight of new text and of the text being typed. */
export function TextBar({ engine, editing }: { engine: Engine; editing: TextEditState | null }) {
  const size = useAppStore((s) => s.textSize)
  const bold = useAppStore((s) => s.textBold)
  return (
    <div className="bar ball-bar" onPointerDown={keepCanvasFocus}>
      <TextStyleButtons
        engine={engine}
        fontSize={editing ? Math.round(editing.fontSize) : size}
        bold={editing ? !!editing.bold : bold}
      />
    </div>
  )
}
