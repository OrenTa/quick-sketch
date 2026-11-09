import type { Rect } from '../types'

/** The ways the drawing can leave the screen. */
export const CLEAR_EFFECTS = ['explode', 'rain', 'dissolve', 'vortex', 'wind', 'pop'] as const
export type ClearEffect = (typeof CLEAR_EFFECTS)[number]

/** Seconds each effect takes, start to finish. */
export const CLEAR_DURATION: Record<ClearEffect, number> = {
  explode: 1.7,
  rain: 2.0,
  dissolve: 1.7,
  vortex: 1.9,
  wind: 2.0,
  pop: 1.7,
}

/** One piece of the drawing: where its center is and a couple of dice rolls. */
export interface FxItem {
  cx: number
  cy: number
  /** Two random numbers in [0, 1), fixed per item so its motion is stable across frames. */
  a: number
  b: number
}

/** Where a piece is at a moment: offset of its center (world units), rotation, scale, opacity. */
export interface Pose {
  dx: number
  dy: number
  rot: number
  scale: number
  alpha: number
}

export interface FxScene {
  /** World units per screen pixel (1 / zoom): speeds are in px/s so they look the same at any zoom. */
  k: number
  view: Rect
}

const TAU = Math.PI * 2
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * (3 - 2 * x)
const HIDDEN: Pose = { dx: 0, dy: 0, rot: 0, scale: 0, alpha: 0 }

/** Pose of one piece `t` seconds into `effect`. */
export function poseAt(effect: ClearEffect, it: FxItem, t: number, sc: FxScene): Pose {
  const { k, view } = sc
  const mx = (view.minX + view.maxX) / 2
  const my = (view.minY + view.maxY) / 2
  switch (effect) {
    case 'explode': {
      // Fly out from the middle of the screen, spinning, then fade as gravity takes over.
      let ang = Math.atan2(it.cy - my, it.cx - mx)
      if (Math.hypot(it.cx - mx, it.cy - my) < 1) ang = it.a * TAU
      ang += (it.b - 0.5) * 0.6
      const speed = (500 + it.a * 700) * k
      return {
        dx: Math.cos(ang) * speed * t,
        dy: Math.sin(ang) * speed * t + 0.5 * 900 * k * t * t,
        rot: (it.b - 0.5) * 12 * t,
        scale: 1,
        alpha: 1 - smooth(clamp01((t - 0.7) / 0.9)),
      }
    }
    case 'rain': {
      // One by one, each piece lets go and falls off the bottom, tipping a little.
      const s = t - it.a * 0.9
      if (s <= 0) return { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1 }
      return {
        dx: 0,
        dy: 0.5 * 2600 * k * s * s,
        rot: (it.b - 0.5) * 1.2 * Math.min(1, s * 2),
        scale: 1,
        alpha: 1,
      }
    }
    case 'dissolve': {
      // Fade away in random order, drifting up and softening.
      const p = clamp01((t - it.a * 0.8) / 0.8)
      return {
        dx: Math.sin(p * 6 + it.b * 6) * 8 * k * p,
        dy: -50 * k * p,
        rot: 0,
        scale: 1 + 0.12 * p,
        alpha: 1 - smooth(p),
      }
    }
    case 'vortex': {
      // Sucked into a whirlpool in the middle of the screen.
      const p = clamp01(t / CLEAR_DURATION.vortex)
      const e = p * p
      const r0 = Math.hypot(it.cx - mx, it.cy - my)
      const a0 = Math.atan2(it.cy - my, it.cx - mx)
      const turn = e * TAU * (1.2 + it.a * 0.8)
      const r = r0 * (1 - e)
      return {
        dx: mx + Math.cos(a0 + turn) * r - it.cx,
        dy: my + Math.sin(a0 + turn) * r - it.cy,
        rot: turn,
        scale: Math.max(0.02, 1 - 0.95 * e),
        alpha: 1 - clamp01((p - 0.7) / 0.3),
      }
    }
    case 'wind': {
      // A gust from the left: the pieces on the right go first, tumbling off to the right.
      const w = view.maxX - view.minX || 1
      const s = t - (1 - clamp01((it.cx - view.minX) / w)) * 0.6
      if (s <= 0) return { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1 }
      return {
        dx: 0.5 * 2200 * k * s * s,
        dy: Math.sin(s * 9 + it.a * 6) * 30 * k - 60 * k * s,
        rot: s * (2 + it.b * 5),
        scale: 1,
        alpha: 1 - clamp01((s - 0.9) / 0.3),
      }
    }
    case 'pop': {
      // Each piece swells like a balloon, wobbles, and pops.
      const s = t - it.a * 0.9
      const swell = 0.45
      if (s <= 0) return { dx: 0, dy: 0, rot: 0, scale: 1, alpha: 1 }
      if (s >= swell + 0.08) return HIDDEN
      if (s >= swell) return { dx: 0, dy: 0, rot: 0, scale: 1.45, alpha: 0.35 }
      const p = s / swell
      return { dx: 0, dy: 0, rot: Math.sin(p * 18) * 0.06 * p, scale: 1 + 0.4 * p * p, alpha: 1 }
    }
  }
}

/** True once a piece has popped (for the pop sound). */
export function hasPopped(it: FxItem, t: number): boolean {
  return t - it.a * 0.9 >= 0.45
}

/** A random effect, never the one used last time. */
export function pickEffect(last: ClearEffect | null, rnd: () => number = Math.random): ClearEffect {
  const choices = CLEAR_EFFECTS.filter((e) => e !== last)
  return choices[Math.floor(rnd() * choices.length)]
}
