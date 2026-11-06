import type { Camera, Rect, SceneItem } from '../types'

/**
 * What every toy needs from the Engine. Toys live in world coordinates and size themselves
 * in screen pixels (divided by the zoom), so they look the same at any zoom.
 */
export interface ToyHost {
  camera(): Camera
  /** The visible part of the canvas, in world units. */
  view(): Rect
  /** The drawing as it is now. */
  items(): readonly SceneItem[]
  requestRender(): void
}

/** Toys stand on a ground this far above the bottom of the view (clear of the bottom toolbar). */
export const GROUND_PX = 80

export function groundY(host: ToyHost): number {
  return host.view().maxY - GROUND_PX / host.camera().zoom
}

/** Seconds between animation frames (0 on the first), capped so a stalled tab doesn't teleport things. */
export class FrameClock {
  private last = 0

  tick(now: number): number {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0
    this.last = now
    return dt
  }

  reset(): void {
    this.last = 0
  }
}
