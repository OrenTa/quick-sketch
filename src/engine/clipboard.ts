import { canvasToBlob } from './export'

export type CopyResult = 'copied' | 'empty' | 'unsupported' | 'blocked'

/**
 * Copy a rendered canvas to the system clipboard as PNG.
 * Call this directly from a user gesture (click / key / pointerup): the canvas is rendered
 * synchronously and the PNG encoding is handed to the clipboard as a promise, which keeps
 * Safari's "must be inside the gesture" rule satisfied.
 */
export async function copyCanvasToClipboard(render: () => HTMLCanvasElement | null): Promise<CopyResult> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return 'unsupported'
  const canvas = render()
  if (!canvas) return 'empty'
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasToBlob(canvas, 'png') })])
    return 'copied'
  } catch (err) {
    console.error('Clipboard write failed', err)
    return 'blocked'
  }
}
