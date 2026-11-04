import type { SketchManager } from '../storage/sketches'
import { useSketchStore } from '../storage/sketches'
import { EditableName } from './EditableName'
import { GridIcon } from './icons'
import { keepCanvasFocus } from './ToolBar'

/** Bottom-left: open the gallery and rename the current sketch. */
export function SketchBar({ manager }: { manager: SketchManager | null }) {
  const current = useSketchStore((s) => s.current)
  const saveError = useSketchStore((s) => s.saveError)

  return (
    <div className="bar bar-left" onPointerDown={keepCanvasFocus}>
      <button
        className="text-btn"
        title="All sketches (⌘O)"
        onClick={() => useSketchStore.getState().setGalleryOpen(true)}
      >
        <GridIcon />
        <span>Sketches</span>
      </button>
      {current && manager && (
        <>
          <div className="sep" />
          <EditableName value={current.name} onRename={(name) => void manager.rename(current.id, name)} />
        </>
      )}
      {saveError && (
        <span className="save-error" title={saveError}>
          ⚠ Not saved
        </span>
      )}
    </div>
  )
}
