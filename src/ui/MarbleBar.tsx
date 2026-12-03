import type { Engine } from '../engine/Engine'
import type { MarbleTool } from '../engine/toys/marbles'
import { useAppStore } from '../store'
import { keepCanvasFocus } from './ToolBar'

const PARTS: { tool: MarbleTool; label: string; emoji: string; hint: string }[] = [
  { tool: 'spout', label: 'Spout', emoji: '🔻', hint: 'Lets marbles out one by one' },
  { tool: 'elevator', label: 'Elevator', emoji: '🛗', hint: 'Marbles rolling into its foot ride up and tip out at the top. Drag its top to make it taller' },
  { tool: 'seesaw', label: 'Seesaw', emoji: '⚖️', hint: 'A plank on a pivot that marbles tip one way, then the other' },
  { tool: 'wheel', label: 'Wheel', emoji: '🎡', hint: 'A free-spinning paddle wheel that falling marbles turn' },
  { tool: 'trampoline', label: 'Trampoline', emoji: '🦘', hint: 'A springy pad that throws marbles up high' },
  { tool: 'bell', label: 'Bell', emoji: '🔔', hint: 'Swings and rings when a marble hits it (each new bell has its own note)' },
  { tool: 'trapdoor', label: 'Trapdoor', emoji: '🚪', hint: 'Collects marbles; when 3 sit on it, it drops open and closes again' },
]

/** Marble-run options: what a click adds, and clearing the machines. */
export function MarbleBar({ engine }: { engine: Engine }) {
  const current = useAppStore((s) => s.marbleTool)
  const setTool = useAppStore((s) => s.setMarbleTool)
  return (
    <div className="bar ball-bar" onPointerDown={keepCanvasFocus}>
      <span className="ball-bar-label">Click adds</span>
      {PARTS.map(({ tool, label, emoji, hint }) => (
        <button key={tool} className={`text-btn${tool === current ? ' active' : ''}`} title={hint} onClick={() => setTool(tool)}>
          <span aria-hidden>{emoji}</span>
          {label}
        </button>
      ))}
      <div className="sep" />
      <button className="text-btn" title="Remove all the machines (spouts stay)" onClick={() => engine.clearMarbleParts()}>
        Clear parts
      </button>
    </div>
  )
}
