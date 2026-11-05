import { useRef } from 'react'
import type { Engine } from '../engine/Engine'
import { CURVES } from '../engine/curves'
import type { CurveItem } from '../engine/types'
import { DiceIcon, PlayIcon } from './icons'
import { keepCanvasFocus } from './ToolBar'

interface Props {
  engine: Engine
  curve: CurveItem
}

/** Side panel for the selected curve: live sliders for its recipe, rainbow, randomize, replay. */
export function CurvePanel({ engine, curve }: Props) {
  const def = CURVES[curve.family]
  // Each slider drag is one undo step: a fresh coalescing key per pointer gesture.
  const gesture = useRef(0)
  const key = (param: string) => `curve:${curve.id}:${param}:${gesture.current}`

  return (
    <div className="curve-panel" onPointerDown={keepCanvasFocus}>
      <div className="curve-panel-title">
        <span>{def.label}</span>
        <span className="curve-panel-blurb" title={def.blurb}>
          {def.blurb}
        </span>
      </div>
      {def.params.map((spec) => {
        const value = curve.params[spec.key] ?? spec.min
        return (
          <label key={spec.key} className="curve-slider">
            <span className="curve-slider-head">
              <span>{spec.label}</span>
              <output>{spec.step >= 1 ? value : value.toFixed(spec.step < 0.01 ? 3 : 2)}</output>
            </span>
            <input
              type="range"
              min={spec.min}
              max={spec.max}
              step={spec.step}
              value={value}
              onPointerDown={() => gesture.current++}
              onBlur={() => gesture.current++}
              onChange={(e) =>
                engine.updateCurve(curve.id, { params: { [spec.key]: Number(e.target.value) } }, key(spec.key))
              }
            />
          </label>
        )
      })}
      <label className="menu-check curve-rainbow">
        <input
          type="checkbox"
          checked={curve.rainbow}
          onChange={(e) => engine.updateCurve(curve.id, { rainbow: e.target.checked })}
        />
        🌈 Rainbow colors
      </label>
      <div className="curve-panel-actions">
        <button title="Random settings" onClick={() => engine.randomizeCurve(curve.id)}>
          <DiceIcon /> Randomize
        </button>
        <button title="Watch it draw again" onClick={() => engine.replayCurve(curve.id)}>
          <PlayIcon /> Replay
        </button>
      </div>
    </div>
  )
}
