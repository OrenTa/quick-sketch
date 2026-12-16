/**
 * Paratroopers (pure logic, no drawing): planes drop them during the cannon game. They float
 * down under a parachute, land on the ground or on a drawing, walk toward the cannon (stepping
 * up slopes, climbing walls, dropping off edges), then plant a bomb next to it. When the fuse
 * runs out the bomb goes off and the cannon takes a hit. A cannon bomb that touches one, or any
 * explosion close by, takes it out (and defuses its bomb).
 *
 * Distances are screen px unless noted; the game converts with `px` (one screen px in world units).
 */

/** Falling speed under the parachute (px/s). */
export const CHUTE_SPEED_PX = 70
/** Walking speed (px/s). */
export const WALK_SPEED_PX = 30
/** Climbing speed up a wall (px/s). */
export const CLIMB_SPEED_PX = 26
/** Free-fall gravity after walking off an edge (px/s²). */
export const TROOPER_GRAVITY_PX = 900
/** Highest step a trooper walks up without climbing (px). */
export const STEP_UP_PX = 8
/** Height of the figure, feet to top of the helmet (px). */
export const TROOPER_HEIGHT_PX = 22
/** How close (horizontally) a trooper must get to plant the bomb (px). */
export const PLANT_REACH_PX = 22
/** Seconds from planting to the bomb going off. */
export const FUSE_S = 2.5
/** Explosions this close (px) take a trooper out. */
export const BLAST_KILL_PX = 46
/** At most this many troopers on the field at once. */
export const MAX_TROOPERS = 5

export type TrooperState = 'chute' | 'walk' | 'climb' | 'fall' | 'plant'

export interface Trooper {
  id: number
  /** Feet position, world units. */
  x: number
  y: number
  state: TrooperState
  /** Falling speed while in free fall (world units / s). */
  vy: number
  /** Seconds alive (drives the walk cycle and the parachute sway). */
  t: number
  /** Facing: 1 right, -1 left. */
  dir: number
  /** Seconds left on the planted bomb's fuse. */
  fuse: number
}

export interface TrooperWorld {
  /** One screen px in world units. */
  px: number
  /** The ground line (world y). */
  floorY: number
  /** Something drawn touches the circle (x, y, r), world units. */
  solid(x: number, y: number, r: number): boolean
  /** The cannon: axle position and where its wheel touches the ground (world units). */
  target: { x: number; y: number; footY: number } | null
}

export function newTrooper(id: number, x: number, y: number): Trooper {
  return { id, x, y, state: 'chute', vy: 0, t: 0, dir: 1, fuse: FUSE_S }
}

/** Standing on something: the ground, or a drawn surface right under the feet. */
function supported(tr: Trooper, w: TrooperWorld): boolean {
  if (tr.y >= w.floorY) return true
  return w.solid(tr.x, tr.y + 1.5 * w.px, 1.5 * w.px)
}

/** Feet (or body) are inside a drawn line at (x, y). */
function blocked(x: number, y: number, w: TrooperWorld): boolean {
  return w.solid(x, y - 2.5 * w.px, 1.5 * w.px)
}

/**
 * Advance one trooper by dt seconds. Returns 'boom' when its planted bomb goes off this step.
 */
export function stepTrooper(tr: Trooper, dt: number, w: TrooperWorld): 'boom' | null {
  const { px } = w
  tr.t += dt
  const c = w.target

  if (tr.state === 'chute') {
    // Drift down with a gentle sway, a little toward the cannon.
    const sway = Math.sin(tr.t * 1.7) * 14 * px
    const lean = c ? Math.sign(c.x - tr.x) * 6 * px : 0
    tr.x += (sway + lean) * dt
    const steps = Math.max(1, Math.ceil((CHUTE_SPEED_PX * dt) / 2))
    for (let i = 0; i < steps; i++) {
      tr.y += (CHUTE_SPEED_PX * px * dt) / steps
      if (supported(tr, w)) {
        tr.y = Math.min(tr.y, w.floorY)
        tr.state = 'walk'
        break
      }
    }
    return null
  }

  if (tr.state === 'plant') {
    tr.fuse -= dt
    return tr.fuse <= 0 ? 'boom' : null
  }

  if (!c) return null // no cannon: stand still and wait
  const dx = c.x - tr.x
  tr.dir = dx < 0 ? -1 : 1

  // Close enough to the cannon (and roughly at its height): plant the bomb.
  if (Math.abs(dx) <= PLANT_REACH_PX * px && Math.abs(tr.y - c.footY) <= 30 * px && tr.state !== 'fall') {
    tr.state = 'plant'
    tr.fuse = FUSE_S
    return null
  }

  if (tr.state === 'fall') {
    tr.vy += TROOPER_GRAVITY_PX * px * dt
    const dist = tr.vy * dt
    const steps = Math.max(1, Math.ceil(dist / (2 * px)))
    for (let i = 0; i < steps; i++) {
      tr.y += dist / steps
      if (supported(tr, w)) {
        tr.y = Math.min(tr.y, w.floorY)
        tr.state = 'walk'
        tr.vy = 0
        break
      }
    }
    return null
  }

  // Right under (or over) the cannon but at another height: climb straight up to it, or let go.
  if (Math.abs(dx) <= PLANT_REACH_PX * px) {
    if (tr.y > c.footY) {
      tr.state = 'climb'
      tr.y = Math.max(c.footY, tr.y - CLIMB_SPEED_PX * px * dt)
    } else if (!supported(tr, w)) tr.state = 'fall'
    return null
  }

  // Walk toward the cannon: step up small rises, climb walls, fall off edges.
  const nx = tr.x + tr.dir * Math.min(Math.abs(dx), WALK_SPEED_PX * px * dt)
  if (!blocked(nx, tr.y, w)) {
    tr.x = nx
    tr.state = 'walk'
  } else {
    let lifted = false
    for (let up = px; up <= STEP_UP_PX * px; up += px) {
      if (!blocked(nx, tr.y - up, w)) {
        tr.x = nx
        tr.y -= up
        lifted = true
        break
      }
    }
    if (!lifted) {
      tr.state = 'climb'
      tr.y -= CLIMB_SPEED_PX * px * dt
      return null
    }
    tr.state = 'walk'
  }
  // Settle onto a slope going down; nothing under the feet → fall.
  if (!supported(tr, w)) {
    let dropped = false
    for (let down = px; down <= STEP_UP_PX * px; down += px) {
      if (tr.y + down >= w.floorY || w.solid(tr.x, tr.y + down + 1.5 * px, 1.5 * px)) {
        tr.y = Math.min(tr.y + down, w.floorY)
        dropped = true
        break
      }
    }
    if (!dropped) {
      tr.state = 'fall'
      tr.vy = 0
    }
  }
  return null
}

/** A cannon bomb at (x, y) with radius r touches this trooper (body, or the parachute while floating). World units. */
export function trooperHit(tr: Trooper, x: number, y: number, r: number, px: number): boolean {
  const h = TROOPER_HEIGHT_PX * px
  const bodyY = Math.max(tr.y - h, Math.min(tr.y, y))
  if (Math.abs(x - tr.x) <= r + 7 * px && Math.abs(y - bodyY) <= r + 2 * px) return true
  if (tr.state === 'chute') return Math.hypot(x - tr.x, y - (tr.y - h - 22 * px)) <= r + 18 * px
  return false
}

/** Troopers left standing after an explosion at (x, y), world units. */
export function survivors(troopers: Trooper[], x: number, y: number, px: number): Trooper[] {
  const reach = BLAST_KILL_PX * px
  return troopers.filter((tr) => Math.hypot(tr.x - x, tr.y - (TROOPER_HEIGHT_PX * px) / 2 - y) > reach)
}
