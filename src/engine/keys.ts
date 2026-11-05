const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image'])
const SLIDER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

/**
 * True when this key press belongs to a focused control rather than to app shortcuts:
 * text fields take everything, sliders keep only their arrow/Home/End keys,
 * and checkboxes or buttons take nothing (so shortcuts keep working after clicking one).
 */
export function isTypingTarget(e: KeyboardEvent): boolean {
  const t = e.target
  if (!(t instanceof HTMLElement)) return false
  if (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true
  if (t instanceof HTMLInputElement) {
    if (t.type === 'range') return SLIDER_KEYS.has(e.key)
    return !NON_TEXT_INPUTS.has(t.type)
  }
  return false
}
