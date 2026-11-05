/**
 * The cannon toy: a little cannon placed on the canvas that fires bombs in a ballistic arc.
 * A bomb that touches a drawn item blows it up (the caller deletes the item).
 *
 * Pure math only — the Engine owns input, rendering, sound and the actual deletion.
 * Positions are world units; sizes/speeds given here in screen px are divided by the zoom
 * by the caller, so the cannon looks and behaves the same at any zoom.
 */

export const CANNON_BARREL_PX = 42
export const BOMB_RADIUS_PX = 6
export const BOMB_GRAVITY_PX = 1500 // px/s²
export const MIN_SPEED_PX = 300 // px/s at 0% power
export const MAX_SPEED_PX = 1700 // px/s at 100% power
/** Dragging this far from the cannon (screen px) aims at full power. */
export const AIM_FULL_PX = 200
/** Clicks within this distance of the cannon (screen px) grab it instead of moving it. */
export const CANNON_GRAB_PX = 34
export const MIN_POWER = 0.05

export interface Cannon {
  x: number
  y: number
  /** Barrel direction in radians, screen convention (y down): -π/4 points up and to the right. */
  angle: number
  /** 0–1, maps to MIN_SPEED_PX…MAX_SPEED_PX. */
  power: number
}

export interface Bomb {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

export interface Blast {
  x: number
  y: number
  /** performance.now() when it went off. */
  start: number
  /** Random seed for the sparks, so each explosion looks a little different. */
  seed: number
}

export const BLAST_MS = 550

export function clampPower(p: number): number {
  return Math.min(1, Math.max(MIN_POWER, p))
}

/** Elevation in whole degrees above the horizon (pointing right = 0°, straight up = 90°). */
export function elevationDegrees(angle: number): number {
  let deg = Math.round((-angle * 180) / Math.PI) % 360
  if (deg > 180) deg -= 360
  if (deg <= -180) deg += 360
  return deg
}

/** End of the barrel, where bombs come out (world units). */
export function muzzle(c: Cannon, zoom: number): [number, number] {
  const len = CANNON_BARREL_PX / zoom
  return [c.x + Math.cos(c.angle) * len, c.y + Math.sin(c.angle) * len]
}

/** Launch velocity (world units / s). */
export function launchVelocity(c: Cannon, zoom: number): [number, number] {
  const speed = (MIN_SPEED_PX + (MAX_SPEED_PX - MIN_SPEED_PX) * c.power) / zoom
  return [Math.cos(c.angle) * speed, Math.sin(c.angle) * speed]
}

/** Aim at a pointer: barrel points at it, power grows with its distance from the cannon. */
export function aimAt(c: Cannon, px: number, py: number, zoom: number): Pick<Cannon, 'angle' | 'power'> {
  const dx = px - c.x
  const dy = py - c.y
  const dist = Math.hypot(dx, dy)
  if (dist * zoom < 1) return { angle: c.angle, power: c.power }
  return { angle: Math.atan2(dy, dx), power: clampPower((dist * zoom) / AIM_FULL_PX) }
}

/** Points along the flight path for `seconds` (world units), for the dotted aiming guide. */
export function trajectory(c: Cannon, zoom: number, seconds: number, step = 1 / 30): [number, number][] {
  const [x0, y0] = muzzle(c, zoom)
  const [vx, vy] = launchVelocity(c, zoom)
  const g = BOMB_GRAVITY_PX / zoom
  const pts: [number, number][] = []
  for (let t = 0; t <= seconds + 1e-9; t += step) pts.push([x0 + vx * t, y0 + vy * t + (g * t * t) / 2])
  return pts
}

/**
 * Move a bomb by `dt` under gravity `g`, checking for a hit every `maxStep` world units of travel
 * so a fast bomb can't skip through a thin line. Returns what `hit` returned for the first hit
 * (the bomb is left at the hit point), or null.
 */
export function stepBomb<T>(b: Bomb, dt: number, g: number, hit: (x: number, y: number, r: number) => T | null, maxStep = b.r): T | null {
  const travel = Math.hypot(b.vx, b.vy) * dt + (g * dt * dt) / 2
  const n = Math.max(1, Math.ceil(travel / Math.max(maxStep, 1e-6)))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    b.vy += g * h
    b.x += b.vx * h
    b.y += b.vy * h
    const found = hit(b.x, b.y, b.r)
    if (found !== null) return found
  }
  return null
}
