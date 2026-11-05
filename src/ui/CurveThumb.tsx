import { useEffect, useRef } from 'react'
import { drawCurveProgress, drawItem, buildItemGeometry } from '../engine/draw'
import type { CurveParams } from '../engine/curves'
import type { CurveFamily, CurveItem } from '../engine/types'

interface Props {
  family: CurveFamily
  params: CurveParams
  rainbow: boolean
  color: string
  size?: number
  /** Replay the drawing animation (e.g. while hovered). */
  animate?: boolean
}

const ANIM_MS = 1400

/** Small canvas preview of a curve; draws itself in a loop when `animate` is on. */
export function CurveThumb({ family, params, rainbow, color, size = 64, animate = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const dpr = window.devicePixelRatio || 1
    canvas.width = size * dpr
    canvas.height = size * dpr
    const ctx = canvas.getContext('2d')!
    const half = size * 0.42
    const item: CurveItem = {
      id: 'thumb', type: 'curve', family, params, rainbow, color,
      // Thin line so dense families (harmonograph, Maurer) stay readable at thumbnail size.
      size: 1.3, cx: size / 2, cy: size / 2, rx: half, ry: half,
    }
    const paint = (progress: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (progress >= 1) drawItem(ctx, item, buildItemGeometry(item))
      else drawCurveProgress(ctx, item, progress)
    }
    if (!animate) {
      paint(1)
      return
    }
    let frame = 0
    const start = performance.now()
    const tick = () => {
      // Draw for ANIM_MS, hold the finished curve briefly, then loop.
      const t = ((performance.now() - start) % (ANIM_MS + 700)) / ANIM_MS
      paint(Math.min(1, t))
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [family, params, rainbow, color, size, animate])

  return <canvas ref={ref} style={{ width: size, height: size, display: 'block' }} aria-hidden />
}
