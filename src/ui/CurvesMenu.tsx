import { useEffect, useRef, useState } from 'react'
import { CURVES, CURVE_FAMILIES, type CurveParams } from '../engine/curves'
import type { CurveFamily } from '../engine/types'
import { useAppStore } from '../store'
import { CurveThumb } from './CurveThumb'
import { DiceIcon, FlowerIcon } from './icons'

interface Props {
  /** Returns nothing; the parent shows a toast with `label`. */
  onAdd(family: CurveFamily, params: CurveParams, rainbow: boolean, label: string): void
}

/** Toolbar popover: pick a curve family (each click cycles through its presets) or roll the dice. */
export function CurvesMenu({ onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState<CurveFamily | null>(null)
  const nextPreset = useRef<Record<string, number>>({})
  const rainbow = useAppStore((s) => s.curveRainbow)
  const setRainbow = useAppStore((s) => s.setCurveRainbow)
  const sound = useAppStore((s) => s.pencilSound)
  const setSound = useAppStore((s) => s.setPencilSound)
  const ref = useRef<HTMLDivElement>(null)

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

  const pick = (family: CurveFamily) => {
    const def = CURVES[family]
    const i = nextPreset.current[family] ?? 0
    nextPreset.current[family] = (i + 1) % def.presets.length
    const preset = def.presets[i]
    setOpen(false)
    onAdd(family, preset.params, rainbow, `${def.label} · ${preset.name}`)
  }

  const surprise = () => {
    const family = CURVE_FAMILIES[Math.floor(Math.random() * CURVE_FAMILIES.length)]
    setOpen(false)
    onAdd(family, CURVES[family].random(), rainbow, `${CURVES[family].label} · surprise!`)
  }

  return (
    <div className="menu-anchor" ref={ref}>
      <button className={open ? 'active' : ''} title="Math curves" onClick={() => setOpen((o) => !o)}>
        <FlowerIcon />
      </button>
      {open && (
        <div className="menu curves-menu" role="menu">
          <div className="curves-title">Math curves</div>
          <div className="curves-grid">
            {CURVE_FAMILIES.map((family) => {
              const def = CURVES[family]
              return (
                <button
                  key={family}
                  className="curve-tile"
                  title={`${def.blurb}\nClick again for the next variation`}
                  onClick={() => pick(family)}
                  onPointerEnter={() => setHovered(family)}
                  onPointerLeave={() => setHovered((h) => (h === family ? null : h))}
                >
                  <CurveThumb
                    family={family}
                    params={def.presets[0].params}
                    rainbow={rainbow}
                    color="#1e1e1e"
                    animate={hovered === family}
                  />
                  <span>{def.label}</span>
                </button>
              )
            })}
            <button className="curve-tile surprise" title="Random curve with random settings" onClick={surprise}>
              <div className="surprise-icon">
                <DiceIcon />
              </div>
              <span>Surprise me</span>
            </button>
          </div>
          <label className="menu-check">
            <input type="checkbox" checked={rainbow} onChange={(e) => setRainbow(e.target.checked)} />
            🌈 Rainbow colors
          </label>
          <label className="menu-check curves-sound">
            <input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} />
            🔊 Sounds (pencil, balls & cannon)
          </label>
        </div>
      )}
    </div>
  )
}
