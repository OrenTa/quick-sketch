import { PAPER, INK } from '../colors'
import { CANNON_SCALE, PLANE_SCALE, elevationDegrees } from './cannon'
import { FUSE_S, TROOPER_HEIGHT_PX, type TrooperState } from './paratroopers'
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
  /** Paratroopers taken out. */
  troopers: number
  /** Hits taken: 1 turns it orange, 2 red, 3 (game over) a burnt-out gray. */
  damage: number
  lives: number
}

export interface PlaneArt {
  x: number
  y: number
  angle: number
  t: number
  /** 1 flying right, -1 flying left (the drawing is mirrored). */
  dir: number
  /** Kamikaze plane diving at the cannon. */
  diver: boolean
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
  /** Bombs the planes dropped on the cannon. */
  enemyBombs: { x: number; y: number; r: number }[]
  /** Shown in the middle of the screen when the cannon is destroyed. */
  gameOver: { x: number; y: number; score: number; troopers: number } | null
  /** Paratroopers: feet position, what they are doing, seconds alive, facing, fuse left while planting. */
  troopers: TrooperArt[]
  /** `t` goes 0 → 1 over an explosion's life. */
  blasts: { x: number; y: number; t: number; seed: number }[]
}

export interface TrooperArt {
  x: number
  y: number
  state: TrooperState
  t: number
  dir: number
  fuse: number
}

export function drawCannonOverlay(ctx: CanvasRenderingContext2D, o: CannonOverlay): void {
  for (const p of o.planes) drawPlane(ctx, p)
  for (const t of o.troopers) drawTrooper(ctx, t)
  if (o.cannon) drawCannon(ctx, o.cannon)
  for (const b of o.bombs) drawBomb(ctx, b.x, b.y, b.r)
  for (const b of o.enemyBombs) drawEnemyBomb(ctx, b.x, b.y, b.r)
  for (const b of o.blasts) drawBlast(ctx, b.x, b.y, b.t, b.seed)
  if (o.gameOver) drawGameOver(ctx, o.gameOver)
}

const DAMAGE_COLORS = [INK, '#f08c00', '#e03131', '#868e96']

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
  if (b.marble) {
    // Glass marble: a white "cat's eye" swirl inside.
    ctx.beginPath()
    ctx.moveTo(-r, r * 0.1)
    ctx.bezierCurveTo(-r * 0.3, -r * 0.7, r * 0.3, r * 0.7, r, -r * 0.1)
    ctx.bezierCurveTo(r * 0.3, r * 0.35, -r * 0.3, -r * 0.35, -r, r * 0.1)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
    ctx.fill()
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
    ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.36)
  }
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
  ctx.strokeStyle = DAMAGE_COLORS[Math.min(c.damage, DAMAGE_COLORS.length - 1)]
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
  const score = (c.score ? `  ·  ✈ ${c.score}` : '') + (c.troopers ? `  ·  🪂 ${c.troopers}` : '')
  const hearts = '♥'.repeat(Math.max(0, c.lives)) + '♡'.repeat(Math.max(0, c.damage))
  const label = `${elevationDegrees(c.angle)}°  ·  ${Math.round(c.power * 100)}%${score}  ·  ${hearts}`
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
 * A little line-drawn propeller plane (mirrored when flying left; kamikaze planes are purple).
 * Hit once: orange with a thin smoke wisp; shot down: red, thick smoke trail and a nose dive.
 */
function drawPlane(ctx: CanvasRenderingContext2D, p: PlaneArt): void {
  if (p.down || p.damaged) {
    const size = p.down ? 5 : 2.5
    const alpha = p.down ? 0.35 : 0.25
    p.trail.forEach(([x, y], i) => {
      const k = i / p.trail.length
      ctx.beginPath()
      ctx.arc(x - 6 * p.dir, y, 2 + size * (1 - k), 0, Math.PI * 2)
      ctx.fillStyle = `rgba(134, 142, 150, ${alpha * k})`
      ctx.fill()
    })
  }
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.scale(p.dir, 1)
  ctx.rotate(p.angle)
  ctx.scale(PLANE_SCALE, PLANE_SCALE)
  ctx.strokeStyle = p.down ? '#e03131' : p.damaged ? '#f08c00' : p.diver ? '#7048e8' : INK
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

/** A plane's bomb: a dark red teardrop with tail fins, nose down. */
function drawEnemyBomb(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#a61e4d'
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.8, r * 1.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath() // fins
  ctx.moveTo(-r * 0.8, -r * 1.9)
  ctx.lineTo(r * 0.8, -r * 1.9)
  ctx.lineTo(0, -r * 0.6)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
  ctx.beginPath()
  ctx.arc(-r * 0.3, -r * 0.3, r * 0.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** "Game over" card in the middle of the screen. */
function drawGameOver(ctx: CanvasRenderingContext2D, g: { x: number; y: number; score: number; troopers: number }): void {
  const w = 260
  const extra = g.troopers ? 20 : 0
  const h = 116 + extra
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)'
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.roundRect(g.x - w / 2, g.y - h / 2, w, h, 14)
  ctx.fill()
  ctx.stroke()
  const top = g.y - h / 2
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#e03131'
  ctx.font = '700 26px system-ui, -apple-system, sans-serif'
  ctx.fillText('Game over', g.x, top + 30)
  ctx.fillStyle = INK
  ctx.font = '600 14px system-ui, -apple-system, sans-serif'
  ctx.fillText(`✈ ${g.score} plane${g.score === 1 ? '' : 's'} shot down`, g.x, top + 64)
  if (g.troopers) ctx.fillText(`🪂 ${g.troopers} paratrooper${g.troopers === 1 ? '' : 's'} stopped`, g.x, top + 84)
  ctx.fillStyle = '#868e96'
  ctx.font = '500 12px system-ui, -apple-system, sans-serif'
  ctx.fillText('Click or press Enter to play again', g.x, top + 92 + extra)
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

const TROOPER_GREEN = '#5c7a29'

/**
 * A little soldier (line drawing, feet at x, y): under a striped parachute while floating,
 * swinging legs while walking, arms up while climbing, crouched over a blinking bomb while planting.
 */
function drawTrooper(ctx: CanvasRenderingContext2D, tr: TrooperArt): void {
  const h = TROOPER_HEIGHT_PX
  const { x, y, dir } = tr
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = INK
  ctx.lineWidth = 1.8
  const planting = tr.state === 'plant'
  const hipY = planting ? y - h * 0.3 : y - h * 0.42
  const neckY = planting ? y - h * 0.62 : y - h * 0.78
  const headR = h * 0.13
  const headY = neckY - headR
  const lean = planting ? dir * 3 : 0

  if (tr.state === 'chute') {
    // Canopy: a striped dome above, strings down to the shoulders.
    const sway = Math.sin(tr.t * 1.7) * 0.12
    const top = headY - 26
    ctx.save()
    ctx.translate(x, y - h * 0.7)
    ctx.rotate(sway)
    ctx.translate(-x, -(y - h * 0.7))
    const r = 17
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(x, top + 6)
      ctx.arc(x, top + 6, r, Math.PI + (i * Math.PI) / 4, Math.PI + ((i + 1) * Math.PI) / 4)
      ctx.closePath()
      ctx.fillStyle = i % 2 ? '#ffffff' : '#ff8787'
      ctx.fill()
    }
    ctx.beginPath()
    ctx.arc(x, top + 6, r, Math.PI, 0)
    ctx.closePath()
    ctx.stroke()
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const sx of [-r, -r / 3, r / 3, r]) {
      ctx.moveTo(x + sx, top + 6)
      ctx.lineTo(x + (sx > 0 ? 3 : -3), neckY + 3)
    }
    ctx.stroke()
    ctx.restore()
    ctx.lineWidth = 1.8
  }

  // Legs
  ctx.beginPath()
  if (planting) {
    ctx.moveTo(x + lean, hipY)
    ctx.lineTo(x - dir * 5, y - 4)
    ctx.lineTo(x - dir * 2, y)
    ctx.moveTo(x + lean, hipY)
    ctx.lineTo(x + dir * 4, y - 5)
    ctx.lineTo(x + dir * 6, y)
  } else if (tr.state === 'chute' || tr.state === 'fall') {
    ctx.moveTo(x, hipY)
    ctx.lineTo(x - 3, y)
    ctx.moveTo(x, hipY)
    ctx.lineTo(x + 3, y)
  } else {
    const swing = tr.state === 'walk' ? Math.sin(tr.t * 9) * 5 : 2
    ctx.moveTo(x, hipY)
    ctx.lineTo(x + swing, y)
    ctx.moveTo(x, hipY)
    ctx.lineTo(x - swing, y)
  }
  // Body
  ctx.moveTo(x + lean, hipY)
  ctx.lineTo(x + lean, neckY)
  // Arms
  const shoulderY = neckY + 3
  if (tr.state === 'chute' || tr.state === 'climb') {
    const reach = tr.state === 'climb' ? Math.sin(tr.t * 8) * 3 : 0
    ctx.moveTo(x + lean, shoulderY)
    ctx.lineTo(x - 5, shoulderY - 7 + reach)
    ctx.moveTo(x + lean, shoulderY)
    ctx.lineTo(x + 5, shoulderY - 7 - reach)
  } else if (planting) {
    ctx.moveTo(x + lean, shoulderY)
    ctx.lineTo(x + dir * 9, y - 5)
  } else {
    const swing = tr.state === 'walk' ? Math.sin(tr.t * 9) * 4 : 0
    ctx.moveTo(x, shoulderY)
    ctx.lineTo(x - swing, hipY + 2)
    ctx.moveTo(x, shoulderY)
    ctx.lineTo(x + swing, hipY + 2)
  }
  ctx.stroke()
  // Head + helmet
  ctx.beginPath()
  ctx.arc(x + lean, headY, headR, 0, Math.PI * 2)
  ctx.fillStyle = PAPER
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x + lean, headY - 0.5, headR + 1.2, Math.PI, 0)
  ctx.closePath()
  ctx.fillStyle = TROOPER_GREEN
  ctx.fill()
  // Backpack bomb while walking; on the ground in front while planting.
  if (planting) {
    const bx = x + dir * 11
    const by = y - 4
    ctx.beginPath()
    ctx.arc(bx, by, 4, 0, Math.PI * 2)
    ctx.fillStyle = '#1b1c1f'
    ctx.fill()
    // Blinks faster as the fuse runs down.
    const left = Math.max(0, tr.fuse) / FUSE_S
    const on = Math.sin(tr.t * (8 + (1 - left) * 30)) > 0
    ctx.beginPath()
    ctx.arc(bx, by - 5, 2, 0, Math.PI * 2)
    ctx.fillStyle = on ? '#fa5252' : '#ffc9c9'
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.roundRect(x - dir * 6 - 2.5, neckY + 2, 5, 7, 1.5)
    ctx.fillStyle = TROOPER_GREEN
    ctx.fill()
  }
  ctx.restore()
}
