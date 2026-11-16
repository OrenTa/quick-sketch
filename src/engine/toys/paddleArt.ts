import { INK } from '../colors'

/** Everything the paddle game shows this frame (screen CSS px). */
export interface PaddleOverlay {
  /** Top-left corner and size. */
  paddle: { x: number; y: number; w: number; h: number } | null
  ball: { x: number; y: number; r: number; stuck: boolean } | null
  /** `t` goes 0 → 1 over a pop's life. */
  pops: { x: number; y: number; t: number; color: string; seed: number }[]
  /** Score + balls left, right-aligned at (x, y). */
  label: { x: number; y: number; popped: number; lives: number } | null
  card: { kind: 'over' | 'cleared'; x: number; y: number; popped: number } | null
}

const FONT = 'system-ui, -apple-system, sans-serif'

export function drawPaddleOverlay(ctx: CanvasRenderingContext2D, o: PaddleOverlay): void {
  for (const p of o.pops) drawPop(ctx, p)
  if (o.paddle) drawPaddle(ctx, o.paddle)
  if (o.ball) drawPaddleBall(ctx, o.ball)
  if (o.label) drawLabel(ctx, o.label)
  if (o.card) drawCard(ctx, o.card)
}

function drawPaddle(ctx: CanvasRenderingContext2D, p: { x: number; y: number; w: number; h: number }): void {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(p.x, p.y, p.w, p.h, p.h / 2)
  const g = ctx.createLinearGradient(0, p.y, 0, p.y + p.h)
  g.addColorStop(0, '#74c0fc')
  g.addColorStop(1, '#1971c2')
  ctx.fillStyle = g
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.stroke()
  // Shine.
  ctx.beginPath()
  ctx.moveTo(p.x + p.h, p.y + p.h * 0.32)
  ctx.lineTo(p.x + p.w - p.h, p.y + p.h * 0.32)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)'
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.stroke()
  ctx.restore()
}

function drawPaddleBall(ctx: CanvasRenderingContext2D, b: { x: number; y: number; r: number; stuck: boolean }): void {
  const { x, y, r } = b
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = '#e03131'
  ctx.fill()
  const shade = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r)
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.85)')
  shade.addColorStop(0.3, 'rgba(255, 255, 255, 0.15)')
  shade.addColorStop(0.75, 'rgba(0, 0, 0, 0)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.35)')
  ctx.fillStyle = shade
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.5
  ctx.stroke()
  if (b.stuck) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
    ctx.font = `600 11px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText('Space', x, y - r - 6)
  }
  ctx.restore()
}

/** A burst of little lines and dots flying out from where the ball hit, in the item's color. */
function drawPop(ctx: CanvasRenderingContext2D, p: { x: number; y: number; t: number; color: string; seed: number }): void {
  const t = Math.min(1, Math.max(0, p.t))
  const ease = 1 - (1 - t) ** 3
  const n = 12
  ctx.save()
  ctx.globalAlpha = 1 - t
  ctx.strokeStyle = p.color
  ctx.fillStyle = p.color
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.5
  for (let i = 0; i < n; i++) {
    const jitter = Math.sin((i + 1) * 12.9898 + p.seed * 78.233) * 0.5 + 0.5
    const a = (i / n) * Math.PI * 2 + p.seed * 6.28
    const r0 = 6 + 30 * ease * (0.7 + jitter * 0.6)
    const r1 = r0 + 8 * (1 - t)
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    if (i % 2 === 0) {
      ctx.beginPath()
      ctx.moveTo(p.x + ca * r0, p.y + sa * r0)
      ctx.lineTo(p.x + ca * r1, p.y + sa * r1)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(p.x + ca * r0, p.y + sa * r0, 2.5 * (1 - t) + 0.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Ring.
  ctx.beginPath()
  ctx.arc(p.x, p.y, 4 + 22 * ease, 0, Math.PI * 2)
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

function drawLabel(ctx: CanvasRenderingContext2D, l: { x: number; y: number; popped: number; lives: number }): void {
  ctx.save()
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.font = `600 14px ${FONT}`
  const hearts = '●'.repeat(Math.max(0, l.lives)) + '○'.repeat(Math.max(0, 3 - l.lives))
  const text = `💥 ${l.popped}   ${hearts}`
  const w = ctx.measureText(text).width + 20
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(l.x - w, l.y - 15, w, 30, 10)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = INK
  ctx.fillText(`💥 ${l.popped}   `, l.x - 10 - ctx.measureText(hearts).width, l.y)
  ctx.fillStyle = '#e03131'
  ctx.fillText(hearts, l.x - 10, l.y)
  ctx.restore()
}

function drawCard(ctx: CanvasRenderingContext2D, c: { kind: 'over' | 'cleared'; x: number; y: number; popped: number }): void {
  const w = 270
  const h = 116
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(c.x - w / 2, c.y - h / 2, w, h, 14)
  ctx.fill()
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = c.kind === 'over' ? '#e03131' : '#2f9e44'
  ctx.font = `700 26px ${FONT}`
  ctx.fillText(c.kind === 'over' ? 'Game over' : 'You cleared it! 🎉', c.x, c.y - 28)
  ctx.fillStyle = INK
  ctx.font = `600 14px ${FONT}`
  ctx.fillText(`💥 ${c.popped} popped`, c.x, c.y + 6)
  ctx.fillStyle = '#868e96'
  ctx.font = `500 12px ${FONT}`
  ctx.fillText(c.kind === 'over' ? 'Click or press Space to play again' : '⌘Z brings it all back', c.x, c.y + 34)
  ctx.restore()
}
