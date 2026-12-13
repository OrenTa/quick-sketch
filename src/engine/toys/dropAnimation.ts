import { attachedLineIds } from '../attach'
import { attachedConnectorIds } from '../flow'
import { itemBounds, rectsIntersect } from '../geometry'
import { transformItem, translation } from '../transform'
import type { SceneItem } from '../types'
import { planDrop } from './drop'
import { groundY, type ToyHost } from './host'
import { itemColliders } from './physics'

const DROP_GRAVITY_PX = 2600 // px/s²
/** Items closer than this (screen px) count as touching and fall together. */
const DROP_TOUCH_PX = 2

export interface DropHost extends ToyHost {
  /** Selected item ids: when any, only they fall. */
  selected(): ReadonlySet<string>
  /** The given items plus the arrows attached to boxes among them, re-routed. */
  withConnectors(items: SceneItem[]): SceneItem[]
  /** Move the items for real, as one undo step (joined to the previous step if `join`). */
  commit(items: SceneItem[], join: boolean): void
  /** Which items are hidden from the committed layer changed: redraw it. */
  invalidate(): void
  /** Landing sound: intensity 0–1. */
  thud(intensity: number): void
}

/** A falling item and how far it has dropped so far (world units). */
export interface Dropping {
  item: SceneItem
  dy: number
}

/**
 * "Drop everything" (gravity): plans where everything lands (see drop.ts), animates the fall
 * — items are drawn offset, the scene isn't touched — and commits the move in one undo step
 * when the last item lands (or right away if anything else needs the scene).
 */
export class DropAnimation {
  private state: {
    start: number
    items: SceneItem[]
    dy: Map<string, number>
    /** Arrows attached to falling boxes (re-routed every frame). */
    followers: Set<string>
    landed: Set<string>
    g: number
    duration: number
    join: boolean
  } | null = null

  constructor(private host: DropHost) {}

  get active(): boolean {
    return this.state !== null
  }

  /** Items drawn by the animation instead of the committed layer. */
  hiddenIds(): string[] {
    return this.state ? [...this.state.items.map((i) => i.id), ...this.state.followers] : []
  }

  /**
   * Let everything on screen (or just the selection) fall straight down and stack, landing on
   * the ground. No-op if nothing would move. `join` makes the fall part of the previous undo step.
   */
  start(join = false): void {
    const zoom = this.host.camera().zoom
    const view = this.host.view()
    const all = this.host.items()
    const selected = this.host.selected()
    // Arrows attached to boxes follow their boxes; they neither fall on their own nor hold anything up.
    const follower = (i: SceneItem) => i.type === 'connector' && ('nodeId' in i.from || 'nodeId' in i.to)
    const movers = all.filter((i) => !follower(i) && (selected.size ? selected.has(i.id) : rectsIntersect(itemBounds(i), view)))
    if (!movers.length) return
    const moverIds = new Set(movers.map((i) => i.id))
    const fixed = all.filter((i) => !moverIds.has(i.id) && !follower(i)).flatMap(itemColliders)
    const plan = planDrop(
      movers.map((i) => ({ id: i.id, segs: itemColliders(i) })),
      fixed,
      groundY(this.host),
      DROP_TOUCH_PX / zoom,
    )
    const falling = movers.filter((i) => (plan.get(i.id) ?? 0) > 0.5 / zoom)
    if (!falling.length) return
    const g = DROP_GRAVITY_PX / zoom
    const maxDy = Math.max(...falling.map((i) => plan.get(i.id)!))
    const nodeIds = new Set(falling.filter((i) => i.type === 'node').map((i) => i.id))
    this.state = {
      start: performance.now(),
      items: falling,
      dy: plan,
      followers: new Set([
        ...attachedConnectorIds(all, nodeIds),
        ...attachedLineIds(all, new Set(falling.map((i) => i.id))).filter((id) => !plan.has(id) || (plan.get(id) ?? 0) <= 0.5 / zoom),
      ]),
      landed: new Set(),
      g,
      duration: Math.sqrt((2 * maxDy) / g) * 1000,
      join,
    }
    this.host.invalidate()
  }

  /** Land everything now and commit the move (one undo step). */
  finish(): void {
    const d = this.state
    if (!d) return
    this.state = null // before committing, so the scene change doesn't cancel it
    const current = new Set(this.host.items())
    const moved = d.items.filter((i) => current.has(i)).map((i) => transformItem(i, translation(0, d.dy.get(i.id)!)))
    this.host.invalidate()
    if (moved.length) this.host.commit(this.host.withConnectors(moved), d.join)
  }

  /** Something else changed the drawing: stop, leaving the items where they were. */
  cancel(): void {
    if (!this.state) return
    this.state = null
    this.host.invalidate()
  }

  /**
   * Advance to `now`: where each falling item is this frame, plus the arrows following them.
   * Plays a thud as each item lands; commits and returns null once everything has landed.
   */
  frame(now: number): { dropping: Dropping[]; followers: SceneItem[] } | null {
    const d = this.state
    if (!d) return null
    const t = (now - d.start) / 1000
    const fallen = (d.g * t * t) / 2
    const zoom = this.host.camera().zoom
    const dropping = d.items.map((item) => {
      const total = d.dy.get(item.id)!
      if (fallen >= total && !d.landed.has(item.id)) {
        d.landed.add(item.id)
        const speed = Math.sqrt(2 * d.g * total) * zoom // px/s at impact
        this.host.thud(Math.min(1, speed / 1800))
      }
      return { item, dy: Math.min(total, fallen) }
    })
    if (now - d.start >= d.duration + 30) {
      this.finish()
      return null
    }
    return { dropping, followers: this.followers(dropping) }
  }

  /** Arrows and lines attached to falling things, re-routed / stretched to where those are this frame. */
  private followers(dropping: Dropping[]): SceneItem[] {
    const followers = this.state?.followers
    if (!followers?.size) return []
    const moved = dropping.map((d) => transformItem(d.item, translation(0, d.dy)))
    return this.host.withConnectors(moved).filter((i) => followers.has(i.id))
  }
}
