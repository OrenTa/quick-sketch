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
  /** Dropping onto the surface below (world units / s while falling). */
  falling: boolean
  vy: number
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

/** The cannon art is drawn for a 32 px barrel; everything scales with the real barrel length. */
export const CANNON_SCALE = CANNON_BARREL_PX / 32
/** From the axle down to the bottom of the wheel (screen px): where the cannon touches the ground. */
export const CANNON_FOOT_PX = 13 * CANNON_SCALE
const CANNON_HALF_BASE_PX = 7 * CANNON_SCALE

/**
 * Let a falling cannon drop under gravity until its wheel touches something `solid`
 * (or `floorY`, the ground at the bottom of the view). Moves at most 2 screen px per check
 * so it can't fall through a thin line.
 */
export function fallCannon(
  c: Cannon,
  dt: number,
  g: number,
  zoom: number,
  floorY: number,
  solid: (x: number, y: number, r: number) => boolean,
): void {
  if (!c.falling) return
  const foot = CANNON_FOOT_PX / zoom
  const half = CANNON_HALF_BASE_PX / zoom
  const r = 1 / zoom
  const touching = () => c.y + foot >= floorY || [-half, 0, half].some((dx) => solid(c.x + dx, c.y + foot, r))
  const land = () => {
    if (c.y + foot > floorY) c.y = floorY - foot // stand exactly on the floor
    c.falling = false
    c.vy = 0
  }
  if (touching()) return land()
  c.vy += g * dt
  let move = c.vy * dt
  const step = 2 / zoom
  while (move > 0) {
    const d = Math.min(step, move)
    c.y += d
    move -= d
    if (touching()) return land()
  }
}

// ---- planes to shoot down ------------------------------------------------------

/** The plane art is drawn ~40 px long; this scales it (and its hit box). */
export const PLANE_SCALE = 1.3
export const PLANE_HALF_LEN_PX = 20 * PLANE_SCALE
export const PLANE_HALF_HEIGHT_PX = 9 * PLANE_SCALE

export interface Plane {
  id: number
  x: number
  y: number
  /** Cruising height; the plane bobs gently around it. */
  baseY: number
  vx: number
  vy: number
  /** Seconds alive (drives the bobbing and the propeller). */
  t: number
  phase: number
  /** Nose angle (radians, clockwise); dips while going down. */
  angle: number
  /** Hit once: changes color and trails a little smoke, but keeps flying. */
  damaged: boolean
  /** Shot down (second hit): falling with a smoke trail. */
  down: boolean
  /** Recent positions while damaged or going down, for the smoke. */
  trail: [number, number][]
  /** A kamikaze plane: comes down from the sky and dives slowly at the cannon. */
  diver: boolean
  /** Bombs this plane may still drop on the cannon. */
  bombsLeft: number
  /** Where it aims its bomb, relative to the cannon (world units): bombers are not perfect. */
  aimErr: number
  /** Paratroopers this plane may still drop. */
  troopersLeft?: number
  /** World x where it drops its next paratrooper. */
  dropX?: number
}

// ---- the planes fight back --------------------------------------------------------

/** Enemy bombs fall slower than the cannon's, so there's time to shoot them. */
export const ENEMY_GRAVITY_PX = 320 // px/s²
export const ENEMY_BOMB_RADIUS_PX = 6
/** Hits the cannon takes before the game is over. */
export const CANNON_LIVES = 3
/** Something within this distance (screen px) of the cannon's axle hits it. */
export const CANNON_HIT_PX = 26
export const DIVER_SPEED_PX = 85 // px/s

/** Where a bomb dropped by this plane now would land at height `targetY` (world x). */
export function enemyLandingX(p: Plane, targetY: number, g: number): number {
  const h = targetY - p.y
  if (h <= 0) return p.x
  return p.x + p.vx * Math.sqrt((2 * h) / g)
}

/** A bomber drops when its bomb would land on (its slightly-off guess of) the cannon. */
export function shouldDropBomb(p: Plane, c: Cannon, g: number, zoom: number): boolean {
  if (p.down || p.diver || p.bombsLeft <= 0 || p.y >= c.y) return false
  const ahead = (enemyLandingX(p, c.y, g) - (c.x + p.aimErr)) * Math.sign(p.vx)
  return ahead >= 0 && ahead * zoom < 40
}

/** A kamikaze plane steers straight at (tx, ty) at `speed`; its nose points where it flies. */
export function stepDiver(p: Plane, tx: number, ty: number, speed: number, dt: number): void {
  p.t += dt
  const dx = tx - p.x
  const dy = ty - p.y
  const d = Math.hypot(dx, dy) || 1
  p.vx = (dx / d) * speed
  p.vy = (dy / d) * speed
  p.x += p.vx * dt
  p.y += p.vy * dt
  p.angle = Math.atan2(p.vy, Math.abs(p.vx)) // drawn mirrored when flying left
}

/** True if a circle at (x, y) with radius r (world units) touches the cannon. */
export function cannonStruck(c: Cannon, x: number, y: number, r: number, zoom: number): boolean {
  return Math.hypot(x - c.x, y - c.y) * zoom <= CANNON_HIT_PX + r * zoom
}

/** True if a bomb (circle at x, y with radius r) touches a flying plane. All world units. */
export function planeHit(p: Plane, x: number, y: number, r: number, zoom: number): boolean {
  if (p.down) return false
  return Math.abs(x - p.x) * zoom <= PLANE_HALF_LEN_PX + r * zoom && Math.abs(y - p.y) * zoom <= PLANE_HALF_HEIGHT_PX + r * zoom
}

/**
 * A bomb hit this plane: the first hit only damages it, the second shoots it down
 * (a little jolt up, `jolt` world units/s, then it falls). Returns true if it went down.
 */
export function hitPlane(p: Plane, jolt: number): boolean {
  if (!p.damaged) {
    p.damaged = true
    return false
  }
  p.down = true
  p.vy = -jolt
  return true
}

/** Fly (or fall) for `dt` seconds. `bob` is the bobbing amplitude, `g` gravity (world units). */
export function stepPlane(p: Plane, dt: number, g: number, bob: number): void {
  p.t += dt
  p.x += p.vx * dt
  if (!p.down) {
    p.y = p.baseY + Math.sin(p.t * 1.6 + p.phase) * bob
    return
  }
  p.vy += g * dt
  p.y += p.vy * dt
  p.angle = Math.min(Math.PI * 0.45, p.angle + dt * 2.2) // nose dives (mirrored when flying left)
}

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
