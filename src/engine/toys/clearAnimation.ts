import { itemBounds, rectsIntersect } from '../geometry'
import type { SceneItem } from '../types'
import { CLEAR_DURATION, hasPopped, pickEffect, poseAt, type ClearEffect, type FxItem } from './clearFx'
import type { ToyHost } from './host'

export interface ClearHost extends ToyHost {
  /** Sound for a piece popping (pitch ~1, high = small). */
  pop(): void
  /** Sound for the explosion effect. */
  boom(): void
}

/** A piece of the old drawing, shown in flight: center, offset, rotation, scale, opacity. */
export interface Ghost {
  item: SceneItem
  cx: number
  cy: number
  dx: number
  dy: number
  rot: number
  scale: number
  alpha: number
}

/**
 * "Clear screen": the drawing is already gone from the scene (one undo step); this plays its
 * goodbye — the visible pieces explode, rain down, dissolve, whirl away, blow off or pop,
 * picked at random. It only draws; cancelling it (undo, new document) just stops the show.
 */
export class ClearAnimation {
  private last: ClearEffect | null = null
  private state: {
    effect: ClearEffect
    start: number
    pieces: { item: SceneItem; fx: FxItem; popped: boolean }[]
  } | null = null

  constructor(private host: ClearHost) {}

  get active(): boolean {
    return this.state !== null
  }

  /** Start playing out `items` (the visible ones are animated). `effect` is for tests/demos. */
  start(items: readonly SceneItem[], effect: ClearEffect = pickEffect(this.last)): void {
    const view = this.host.view()
    const pieces = items
      .map((item) => ({ item, b: itemBounds(item) }))
      .filter(({ b }) => rectsIntersect(b, view))
      .map(({ item, b }) => ({
        item,
        fx: { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, a: Math.random(), b: Math.random() },
        popped: false,
      }))
    if (!pieces.length) return
    this.last = effect
    this.state = { effect, start: performance.now(), pieces }
    if (effect === 'explode') this.host.boom()
    this.host.requestRender()
  }

  cancel(): void {
    if (!this.state) return
    this.state = null
    this.host.requestRender()
  }

  /** The pieces' poses at `now`, or null when the show is over. */
  frame(now: number): Ghost[] | null {
    const s = this.state
    if (!s) return null
    const t = (now - s.start) / 1000
    if (t >= CLEAR_DURATION[s.effect]) {
      this.state = null
      return null
    }
    const scene = { k: 1 / this.host.camera().zoom, view: this.host.view() }
    const out: Ghost[] = []
    for (const p of s.pieces) {
      if (s.effect === 'pop' && !p.popped && hasPopped(p.fx, t)) {
        p.popped = true
        this.host.pop()
      }
      const pose = poseAt(s.effect, p.fx, t, scene)
      if (pose.alpha <= 0.003 || pose.scale <= 0.003) continue
      out.push({ item: p.item, cx: p.fx.cx, cy: p.fx.cy, ...pose })
    }
    return out
  }
}
