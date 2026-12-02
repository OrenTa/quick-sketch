import { useEffect, useRef, useState } from 'react'
import type { Tool } from '../engine/types'
import { useAppStore } from '../store'
import { BallIcon, CannonIcon, ClearIcon, DropIcon, MarbleIcon, MusicIcon, PaddleIcon, GameIcon } from './icons'

/** The playful tools, kept out of the main toolbar so it stays about work. Shortcuts still work everywhere. */
export const PLAY_TOOLS: { tool: Tool; label: string; hint: string; key: string; icon: () => React.JSX.Element }[] = [
  { tool: 'ball', label: 'Bouncy balls', hint: 'Click to drop, drag to throw', key: 'G', icon: BallIcon },
  { tool: 'marble', label: 'Marble run', hint: 'Draw ramps, click to add a marble spout', key: 'M', icon: MarbleIcon },
  { tool: 'cannon', label: 'Cannon', hint: 'Shoot down planes, blow up your drawing', key: 'K', icon: CannonIcon },
  { tool: 'paddle', label: 'Paddle game', hint: 'Pop your drawing with a bouncing ball', key: 'J', icon: PaddleIcon },
]

interface Props {
  onDrop(): void
  onClear(): void
}

/** Toolbar 🎮 button: a drawer with the toys, gravity, the clear show and the musical-lines switch. */
export function PlayMenu({ onDrop, onClear }: Props) {
  const [open, setOpen] = useState(false)
  const tool = useAppStore((s) => s.tool)
  const musical = useAppStore((s) => s.musicalLines)
  const sound = useAppStore((s) => s.pencilSound)
  const ref = useRef<HTMLDivElement>(null)
  const active = PLAY_TOOLS.find((t) => t.tool === tool)
  const ButtonIcon = active?.icon ?? GameIcon

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const run = (fn: () => void) => {
    setOpen(false)
    fn()
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button
        className={active ? 'active' : ''}
        title={active ? `${active.label} (${active.key}) — click for more toys` : 'Play — toys, games and musical lines'}
        onClick={() => setOpen((o) => !o)}
      >
        <ButtonIcon />
      </button>
      {open && (
        <div className="menu flow-menu play-menu" role="menu">
          {PLAY_TOOLS.map(({ tool: t, label, hint, key, icon: ToolIcon }) => (
            <button key={t} role="menuitem" className={t === tool ? 'active' : ''} onClick={() => run(() => useAppStore.getState().setTool(t))}>
              <ToolIcon />
              <span className="flow-menu-text">
                <span>{label}</span>
                <small>{hint}</small>
              </span>
              <kbd>{key}</kbd>
            </button>
          ))}
          <div className="menu-sep" />
          <button role="menuitem" onClick={() => run(onDrop)}>
            <DropIcon />
            <span className="flow-menu-text">
              <span>Gravity</span>
              <small>Everything on screen falls and stacks up</small>
            </span>
            <kbd>D</kbd>
          </button>
          <button role="menuitem" onClick={() => run(onClear)}>
            <ClearIcon />
            <span className="flow-menu-text">
              <span>Clear with a show</span>
              <small>A surprise animation; ⌘Z brings it back</small>
            </span>
            <kbd>X</kbd>
          </button>
          <label className="menu-check">
            <input type="checkbox" checked={musical} onChange={(e) => useAppStore.getState().setMusicalLines(e.target.checked)} />
            <MusicIcon />
            <span className="flow-menu-text">
              <span>Musical lines</span>
              <small>Balls play notes: long lines low, short high, color = instrument</small>
            </span>
          </label>
          {musical && !sound && (
            <label className="menu-check menu-check-plain">
              <input type="checkbox" checked={sound} onChange={(e) => useAppStore.getState().setPencilSound(e.target.checked)} />
              🔊 Sounds are off — turn them on to hear the notes
            </label>
          )}
        </div>
      )}
    </div>
  )
}
