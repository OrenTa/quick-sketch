import { useEffect, useRef, useState } from 'react'

const DELAY_MS = 250
/** Moving from one button to the next within this time shows the next tip at once. */
const WARM_MS = 600

/**
 * Quick tooltips for every element with a `title`: the browser's own take about a second to
 * appear. On hover the title moves to `data-tip` (so the slow native one never shows) and a
 * small dark bubble appears after DELAY_MS, below the element (or above it in the lower half).
 */
export function FastTooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; above: boolean } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [shift, setShift] = useState(0)

  useEffect(() => {
    let current: HTMLElement | null = null
    let timer = 0
    let hiddenAt = 0
    const hide = () => {
      window.clearTimeout(timer)
      if (current) hiddenAt = performance.now()
      current = null
      setTip(null)
    }
    const show = (el: HTMLElement) => {
      if (!el.isConnected || current !== el) return
      const text = el.dataset.tip
      if (!text) return
      const r = el.getBoundingClientRect()
      const above = r.top > window.innerHeight / 2
      setShift(0)
      setTip({ text, x: r.left + r.width / 2, y: above ? r.top - 8 : r.bottom + 8, above })
    }
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      const el = (e.target as Element | null)?.closest?.('[title], [data-tip]') as HTMLElement | null
      if (el === current) return
      const warm = performance.now() - hiddenAt < WARM_MS
      hide()
      if (!el) return
      const title = el.getAttribute('title')
      if (title) {
        el.dataset.tip = title
        el.removeAttribute('title')
      }
      current = el
      timer = window.setTimeout(() => show(el), warm ? 0 : DELAY_MS)
    }
    const out = (e: PointerEvent) => {
      if (current && !current.contains(e.relatedTarget as Node | null)) hide()
    }
    document.addEventListener('pointerover', over)
    document.addEventListener('pointerout', out)
    document.addEventListener('pointerdown', hide, true)
    window.addEventListener('blur', hide)
    return () => {
      hide()
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerout', out)
      document.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('blur', hide)
    }
  }, [])

  // Keep the bubble on screen.
  useEffect(() => {
    const el = box.current
    if (!el || !tip) return
    const r = el.getBoundingClientRect()
    const fix = r.left < 8 ? 8 - r.left : r.right > window.innerWidth - 8 ? window.innerWidth - 8 - r.right : 0
    if (fix) setShift((s) => s + fix)
  }, [tip])

  if (!tip) return null
  return (
    <div
      ref={box}
      className="fast-tip"
      role="tooltip"
      style={{
        left: tip.x + shift,
        top: tip.y,
        transform: `translate(-50%, ${tip.above ? '-100%' : '0'})`,
      }}
    >
      {tip.text}
    </div>
  )
}
