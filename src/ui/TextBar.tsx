import type { Engine, TextEditState } from '../engine/Engine'
import { TEXT_SIZES, useAppStore } from '../store'
import { keepCanvasFocus } from './ToolBar'

/**
 * Text size + Bold buttons. Picking one restyles the selected text / the text being typed,
 * and becomes the style for new text.
 */
export function TextStyleButtons({ engine, fontSize, bold }: { engine: Engine; fontSize: number | null; bold: boolean | null }) {
  const pickSize = (value: number) => {
    useAppStore.getState().setTextSize(value)
    engine.setTextStyle({ fontSize: value })
  }
  const toggleBold = () => {
    const next = !bold
    useAppStore.getState().setTextBold(next)
    engine.setTextStyle({ bold: next })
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
