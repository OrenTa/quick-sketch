import type { Engine } from '../engine/Engine'
import { BackIcon, DuplicateIcon, FrontIcon, TrashIcon } from './icons'
import { keepCanvasFocus } from './ToolBar'

/** Actions for the current selection (top-right). */
export function SelectionBar({ engine, count }: { engine: Engine; count: number }) {
  return (
    <div className="bar selection-bar" onPointerDown={keepCanvasFocus}>
      <span className="selection-count">{count === 1 ? '1 item' : `${count} items`}</span>
      <div className="sep" />
      <button title="Bring to front (⌘⇧])" onClick={() => engine.arrangeSelection('front')}>
        <FrontIcon />
      </button>
      <button title="Send to back (⌘⇧[)" onClick={() => engine.arrangeSelection('back')}>
        <BackIcon />
      </button>
      <button title="Duplicate (⌘D)" onClick={() => engine.duplicateSelection()}>
        <DuplicateIcon />
      </button>
      <button title="Delete (⌫)" onClick={() => engine.deleteSelection()}>
        <TrashIcon />
      </button>
    </div>
  )
}
