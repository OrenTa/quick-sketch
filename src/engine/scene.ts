import type { SceneItem } from './types'

/**
 * Undoable commands. Removals remember each item's original index so undo
 * restores the exact z-order.
 */
export type Command =
  | { kind: 'add'; items: SceneItem[] }
  | { kind: 'remove'; entries: { item: SceneItem; index: number }[] }
  | { kind: 'update'; before: SceneItem[]; after: SceneItem[]; key?: string }
  | { kind: 'reorder'; before: SceneItem[]; after: SceneItem[] }
  /** Several commands undone/redone together as one step. */
  | { kind: 'group'; cmds: Command[] }

/**
 * The document model: an ordered list of items (bottom → top) plus undo/redo history.
 * Items are treated as immutable — updates replace the object — so renderers can cache by identity.
 */
export class Scene {
  private items: SceneItem[] = []
  private undoStack: Command[] = []
  private redoStack: Command[] = []
  onChange: (() => void) | null = null

  getItems(): readonly SceneItem[] {
    return this.items
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0
  }

  addItem(item: SceneItem): void {
    this.addItems([item])
  }

  /** Add several items as one undo step (appended on top, in order). */
  addItems(items: SceneItem[]): void {
    if (items.length > 0) this.execute({ kind: 'add', items })
  }

  /** Replace the item with the same id, in place (keeps z-order). */
  updateItem(after: SceneItem): void {
    this.updateItems([after])
  }

  /**
   * Replace several items by id as one undo step. Unknown ids are ignored.
   * Consecutive updates with the same `coalesceKey` (e.g. one slider drag) merge into a
   * single undo step that returns to the state before the first of them.
   * `joinPrevious` makes this update part of the previous undo step (e.g. things falling
   * after an explosion undo together with the explosion).
   */
  updateItems(afters: SceneItem[], opts: { coalesceKey?: string; joinPrevious?: boolean } = {}): void {
    const current = new Map(this.items.map((i) => [i.id, i]))
    const before: SceneItem[] = []
    const after: SceneItem[] = []
    for (const a of afters) {
      const b = current.get(a.id)
      if (b && b !== a) {
        before.push(b)
        after.push(a)
      }
    }
    if (after.length === 0) return

    const top = this.undoStack[this.undoStack.length - 1]
    if (
      opts.coalesceKey &&
      top?.kind === 'update' &&
      top.key === opts.coalesceKey &&
      this.redoStack.length === 0 &&
      top.after.length === after.length &&
      top.after.every((item, i) => item.id === after[i].id)
    ) {
      top.after = after
      this.replace(after)
      this.changed()
      return
    }
    const cmd: Command = { kind: 'update', before, after, key: opts.coalesceKey }
    if (opts.joinPrevious && top && this.redoStack.length === 0) {
      this.apply(cmd)
      this.undoStack[this.undoStack.length - 1] = { kind: 'group', cmds: [top, cmd] }
      this.changed()
      return
    }
    this.execute(cmd)
  }

  /** Move items to the top (`front`) or bottom of the stack, keeping their relative order. */
  reorder(ids: Iterable<string>, to: 'front' | 'back'): void {
    const idSet = new Set(ids)
    const moving = this.items.filter((i) => idSet.has(i.id))
    const rest = this.items.filter((i) => !idSet.has(i.id))
    const after = to === 'front' ? [...rest, ...moving] : [...moving, ...rest]
    if (moving.length === 0 || after.every((item, i) => item === this.items[i])) return
    this.execute({ kind: 'reorder', before: [...this.items], after })
  }

  /** `joinPrevious` makes the removal part of the previous undo step (e.g. one paddle game's pops). */
  removeItems(ids: Iterable<string>, opts: { joinPrevious?: boolean } = {}): void {
    const idSet = new Set(ids)
    const entries = this.items.map((item, index) => ({ item, index })).filter((e) => idSet.has(e.item.id))
    if (entries.length === 0) return
    const cmd: Command = { kind: 'remove', entries }
    const top = this.undoStack[this.undoStack.length - 1]
    if (opts.joinPrevious && top && this.redoStack.length === 0) {
      this.apply(cmd)
      this.undoStack[this.undoStack.length - 1] = { kind: 'group', cmds: [top, cmd] }
      this.changed()
      return
    }
    this.execute(cmd)
  }

  undo(): boolean {
    const cmd = this.undoStack.pop()
    if (!cmd) return false
    this.revert(cmd)
    this.redoStack.push(cmd)
    this.changed()
    return true
  }

  redo(): boolean {
    const cmd = this.redoStack.pop()
    if (!cmd) return false
    this.apply(cmd)
    this.undoStack.push(cmd)
    this.changed()
    return true
  }

  /** Replace the whole document (e.g. when opening a sketch). Clears history. */
  load(items: SceneItem[]): void {
    this.items = [...items]
    this.undoStack = []
    this.redoStack = []
    this.changed()
  }

  private execute(cmd: Command): void {
    this.apply(cmd)
    this.undoStack.push(cmd)
    this.redoStack = []
    this.changed()
  }

  private apply(cmd: Command): void {
    switch (cmd.kind) {
      case 'add':
        this.items.push(...cmd.items)
        break
      case 'remove': {
        const ids = new Set(cmd.entries.map((e) => e.item.id))
        this.items = this.items.filter((i) => !ids.has(i.id))
        break
      }
      case 'update':
        this.replace(cmd.after)
        break
      case 'reorder':
        this.restoreOrder(cmd.after)
        break
      case 'group':
        for (const c of cmd.cmds) this.apply(c)
        break
    }
  }

  private revert(cmd: Command): void {
    switch (cmd.kind) {
      case 'add': {
        const ids = new Set(cmd.items.map((i) => i.id))
        this.items = this.items.filter((i) => !ids.has(i.id))
        break
      }
      case 'remove': {
        // Reinsert in ascending original index so each lands where it was.
        const sorted = [...cmd.entries].sort((a, b) => a.index - b.index)
        for (const { item, index } of sorted) this.items.splice(index, 0, item)
        break
      }
      case 'update':
        this.replace(cmd.before)
        break
      case 'reorder':
        this.restoreOrder(cmd.before)
        break
      case 'group':
        for (const c of [...cmd.cmds].reverse()) this.revert(c)
        break
    }
  }

  /** Apply a saved stacking order, using the current version of each item (it may have been edited since). */
  private restoreOrder(order: SceneItem[]): void {
    const current = new Map(this.items.map((i) => [i.id, i]))
    this.items = order.map((i) => current.get(i.id)).filter((i): i is SceneItem => i !== undefined)
  }

  private replace(items: SceneItem[]): void {
    const byId = new Map(items.map((i) => [i.id, i]))
    this.items = this.items.map((i) => byId.get(i.id) ?? i)
  }

  private changed(): void {
    this.onChange?.()
  }
}
