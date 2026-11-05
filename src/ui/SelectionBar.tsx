import type { Engine } from '../engine/Engine'
import { useAppStore } from '../store'
import { NODE_SHAPES } from './FlowMenu'
import { BackIcon, DuplicateIcon, ElbowIcon, FrontIcon, StraightIcon, TrashIcon } from './icons'
import { keepCanvasFocus } from './ToolBar'

/** Actions for the current selection (top-right), plus box-shape / arrow-style buttons for flowcharts. */
export function SelectionBar({ engine, count }: { engine: Engine; count: number }) {
  const hasNodes = useAppStore((s) => s.selectionHasNodes)
  const hasConnectors = useAppStore((s) => s.selectionHasConnectors)
  return (
    <div className="bar selection-bar" onPointerDown={keepCanvasFocus}>
      <span className="selection-count">{count === 1 ? '1 item' : `${count} items`}</span>
      <div className="sep" />
      {hasNodes && (
        <>
          {NODE_SHAPES.map(({ shape, label, icon: ShapeIcon }) => (
            <button key={shape} title={`Make box: ${label}`} onClick={() => engine.setNodeShape(shape)}>
              <ShapeIcon />
            </button>
          ))}
          <div className="sep" />
        </>
      )}
      {hasConnectors && (
        <>
          <button title="Right-angle arrows" onClick={() => engine.setConnectorRouting('elbow')}>
            <ElbowIcon />
          </button>
          <button title="Straight arrows" onClick={() => engine.setConnectorRouting('straight')}>
            <StraightIcon />
          </button>
          <div className="sep" />
        </>
      )}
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
