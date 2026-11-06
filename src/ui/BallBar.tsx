import { MAX_BOUNCE } from '../engine/toys/physics'
import { BALL_BOUNCES, useAppStore } from '../store'
import { keepCanvasFocus } from './ToolBar'

/** Ball tool options: how bouncy the NEXT dropped ball is. Balls already bouncing keep theirs. */
export function BallBar() {
  const bounce = useAppStore((s) => s.ballBounce)
  const setBounce = useAppStore((s) => s.setBallBounce)
  return (
    <div className="bar ball-bar" onPointerDown={keepCanvasFocus}>
      <span className="ball-bar-label">Next ball</span>
      {BALL_BOUNCES.map(({ label, emoji, value }) => (
        <button
          key={label}
          className={`text-btn${Math.abs(bounce - value) < 0.005 ? ' active' : ''}`}
          title={`${label} — keeps ${Math.round(value * 100)}% of its speed each bounce`}
          onClick={() => setBounce(value)}
        >
          <span aria-hidden>{emoji}</span>
          {label}
        </button>
      ))}
      <div className="sep" />
      <input
        type="range"
        className="ball-bar-slider"
        aria-label="Bounciness"
        title="Bounciness of the next ball"
        min={0}
        max={MAX_BOUNCE}
        step={0.01}
        value={bounce}
        onChange={(e) => setBounce(Number(e.target.value))}
      />
      <span className="ball-bar-value">{Math.round(bounce * 100)}%</span>
    </div>
  )
}
