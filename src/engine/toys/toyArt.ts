import { PAPER, INK } from '../colors'
import { CANNON_SCALE, PLANE_SCALE, elevationDegrees } from './cannon'
import type { Ball } from './physics'

/**
 * Pictures for the toys. Balls are drawn in world coordinates (the caller sets the camera);
 * the cannon, planes, bombs and explosions in screen CSS px — line drawings like the sketch.
 */

export interface CannonArt {
  x: number
  y: number
  angle: number
  power: number
  /** Show the whole dotted flight path (aiming) rather than just its start. */
  aiming: boolean
  path: [number, number][]
  /** Planes shot down. */
  score: number
}

export interface PlaneArt {
  x: number
  y: number
  angle: number
  t: number
  /** Hit once: orange with a thin smoke wisp. */
  damaged: boolean
  down: boolean
  trail: [number, number][]
}

/** Everything the cannon game shows this frame (screen CSS px). */
export interface CannonOverlay {
  cannon: CannonArt | null
  planes: PlaneArt[]
  bombs: { x: number; y: number; r: number }[]
  /** `t` goes 0 → 1 over an explosion's life. */
  blasts: { x: number; y: number; t: number; seed: number }[]
}

export function drawCannonOverlay(ctx: CanvasRenderingContext2D, o: CannonOverlay): void {
  for (const p of o.planes) drawPlane(ctx, p)
  if (o.cannon) drawCannon(ctx, o.cannon)
  for (const b of o.bombs) drawBomb(ctx, b.x, b.y, b.r)
  for (const b of o.blasts) drawBlast(ctx, b.x, b.y, b.t, b.seed)
}

/** A shiny rubber ball with a stripe that spins as it rolls. */
export function drawBall(ctx: CanvasRenderingContext2D, b: Ball): void {
  const { x, y, r } = b
  ctx.save()
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = b.color
  ctx.fill()
  ctx.clip()
  ctx.translate(x, y)
  ctx.rotate(b.angle)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
  ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.36)
  ctx.restore()
  // Light from the top-left, shadow toward the edge.
  const shade = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r)
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.8)')
  shade.addColorStop(0.25, 'rgba(255, 255, 255, 0.15)')
  shade.addColorStop(0.7, 'rgba(0, 0, 0, 0)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.35)')
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = shade
  ctx.fill()
}

// ---- cannon toy (all in screen CSS px) ------------------------------------------

function drawCannon(ctx: CanvasRenderingContext2D, c: CannonArt): void {
  // Dotted flight guide, fading out along the way.
  const n = c.path.length
  c.path.forEach(([x, y], i) => {
    if (i === 0) return
    ctx.beginPath()
    ctx.arc(x, y, 2, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(224, 49, 49, ${c.aiming ? 0.75 * (1 - i / (n + 4)) : 0.55})`
    ctx.fill()
  })

  // A simple line drawing, like the rest of the sketch.
  ctx.save()
  ctx.translate(c.x, c.y)
  ctx.scale(CANNON_SCALE, CANNON_SCALE)
  ctx.strokeStyle = INK
  ctx.lineWidth = 2 / CANNON_SCALE
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Barrel: a tapered tube with a rounded back and a rim at the muzzle.
  ctx.save()
  ctx.rotate(c.angle)
  ctx.beginPath()
  ctx.moveTo(-6, -7)
  ctx.lineTo(28, -5)
  ctx.lineTo(28, 5)
  ctx.lineTo(-6, 7)
  ctx.arc(-6, 0, 7, Math.PI / 2, -Math.PI / 2)
  ctx.closePath()
  ctx.fillStyle = PAPER
  ctx.fill() // paper-colored inside so the wheel line doesn't show through
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(28, -7)
  ctx.lineTo(28, 7)
  ctx.moveTo(32, -7)
  ctx.lineTo(32, 7)
  ctx.moveTo(28, -7)
  ctx.lineTo(32, -7)
  ctx.moveTo(28, 7)
  ctx.lineTo(32, 7)
  ctx.stroke()
  ctx.restore()
  // Wheel with spokes.
  ctx.beginPath()
  ctx.arc(0, 4, 9, 0, Math.PI * 2)
  ctx.fillStyle = PAPER
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6
    ctx.moveTo(Math.cos(a) * 9, 4 + Math.sin(a) * 9)
    ctx.lineTo(-Math.cos(a) * 9, 4 - Math.sin(a) * 9)
  }
  ctx.stroke()
  ctx.restore()

  // Angle, power and planes shot down, under the cannon.
  const score = c.score ? `  ·  ✈ ${c.score}` : ''
  const label = `${elevationDegrees(c.angle)}°  ·  ${Math.round(c.power * 100)}%${score}`
  ctx.font = '600 11px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const w = ctx.measureText(label).width + 12
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  ctx.roundRect(c.x - w / 2, c.y + 22, w, 17, 6)
  ctx.fill()
  ctx.fillStyle = INK
  ctx.fillText(label, c.x, c.y + 25)
}

/**
 * A little line-drawn propeller plane flying right. Hit once: orange with a thin smoke wisp;
 * shot down: red, thick smoke trail and a nose dive.
 */
function drawPlane(ctx: CanvasRenderingContext2D, p: PlaneArt): void {
  if (p.down || p.damaged) {
    const size = p.down ? 5 : 2.5
    const alpha = p.down ? 0.35 : 0.25
    p.trail.forEach(([x, y], i) => {
      const k = i / p.trail.length
      ctx.beginPath()
      ctx.arc(x - 6, y, 2 + size * (1 - k), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(134, 142, 150, ${alpha * k})`
      ctx.fill()
    })
  }
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(p.angle)
  ctx.scale(PLANE_SCALE, PLANE_SCALE)
  ctx.strokeStyle = p.down ? '#e03131' : p.damaged ? '#f08c00' : INK
  ctx.lineWidth = 1.8 / PLANE_SCALE
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.fillStyle = PAPER
  // Body: rounded nose on the right, tapering to the tail on the left.
  ctx.beginPath()
  ctx.moveTo(-18, -2)
  ctx.quadraticCurveTo(4, -6, 14, -4)
  ctx.quadraticCurveTo(19, 0, 14, 4)
  ctx.quadraticCurveTo(0, 5, -18, 1)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  // Tail fin
  ctx.moveTo(-18, -2)
  ctx.lineTo(-20, -9)
  ctx.lineTo(-13, -3)
  // Wing (seen from the side, a bit below the middle)
  ctx.moveTo(-4, 2)
  ctx.lineTo(4, 2)
  ctx.lineTo(-1, 9)
  ctx.lineTo(-8, 9)
  ctx.closePath()
  // Window
  ctx.moveTo(9, -3)
  ctx.lineTo(9, 0)
  ctx.lineTo(13, 0)
  ctx.stroke()
  // Spinning propeller: a vertical line whose length flickers.
  const blade = 7 * Math.abs(Math.cos(p.t * 40))
  ctx.beginPath()
  ctx.moveTo(19, -blade)
  ctx.lineTo(19, blade)
  ctx.stroke()
  ctx.restore()
}

function drawBomb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = '#1b1c1f'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
  ctx.fill()
  // Fuse spark, flickering.
  const flick = 0.6 + Math.random() * 0.6
  ctx.beginPath()
  ctx.arc(x + r * 0.6, y - r * 1.05, r * 0.45 * flick, 0, Math.PI * 2)
  ctx.fillStyle = Math.random() < 0.5 ? '#ffd43b' : '#ff922b'
  ctx.fill()
}

/** Flash + fireball that grows and fades, sparks flying out, a smoke puff left behind. */
function drawBlast(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, seed: number): void {
  const ease = 1 - (1 - t) ** 3
  const r = 10 + 42 * ease
  ctx.save()
  // Smoke
  ctx.globalAlpha = 0.45 * (1 - t)
  ctx.fillStyle = '#868e96'
  ctx.beginPath()
  ctx.arc(x, y - 10 * t, r * 1.15, 0, Math.PI * 2)
  ctx.fill()
  // Fireball
  ctx.globalAlpha = Math.max(0, 1 - t * 1.2)
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, '#fff3bf')
  g.addColorStop(0.35, '#ffd43b')
  g.addColorStop(0.7, '#ff6b00')
  g.addColorStop(1, 'rgba(224, 49, 49, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  // Sparks
  ctx.globalAlpha = Math.max(0, 1 - t)
  ctx.fillStyle = '#ff922b'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + seed * 6.283
    const d = (18 + 60 * (((seed * 97 + i * 0.37) % 1) * 0.6 + 0.4)) * ease
    ctx.beginPath()
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d + 30 * t * t, 2.2 * (1 - t) + 0.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
