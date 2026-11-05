import { useCallback, useEffect, useRef, useState } from 'react'
import { Engine, type TextEditState } from './engine/Engine'
import { copyCanvasToClipboard, type CopyResult } from './engine/clipboard'
import { downloadImage, renderToCanvas, type ImageFormat } from './engine/export'
import { isTypingTarget } from './engine/keys'
import type { Rect } from './engine/types'
import { PencilSound } from './audio/pencil'
import { SketchManager, useSketchStore } from './storage/sketches'
import { PALETTE, useAppStore } from './store'
import { CurvePanel } from './ui/CurvePanel'
import { Gallery } from './ui/Gallery'
import { SketchBar } from './ui/SketchBar'
import { UndoIcon } from './ui/icons'
import { TextEditor } from './ui/TextEditor'
import { TOOL_KEYS, ToolBar, keepCanvasFocus } from './ui/ToolBar'

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [manager, setManager] = useState<SketchManager | null>(null)
  const galleryOpen = useSketchStore((s) => s.galleryOpen)
  const [toast, setToast] = useState<string | null>(null)
  const [textEdit, setTextEdit] = useState<TextEditState | null>(null)
  const [capturing, setCapturing] = useState(false)
  const tool = useAppStore((s) => s.tool)
  const canUndo = useAppStore((s) => s.canUndo)
  const canRedo = useAppStore((s) => s.canRedo)
  const zoom = useAppStore((s) => s.zoom)
  const selectedCurve = useAppStore((s) => s.selectedCurve)
  const pencilSoundOn = useAppStore((s) => s.pencilSound)
  const [pencil] = useState(() => new PencilSound())

  useEffect(() => {
    let mgr: SketchManager | null = null
    const instance = new Engine(canvasRef.current!, {
      getBrush: () => {
        const { color, size } = useAppStore.getState()
        return { color, size }
      },
      onStateChange: (state) => useAppStore.getState().setEngineState(state),
      onTextEdit: setTextEdit,
      onRequestTool: (tool) => useAppStore.getState().setTool(tool),
      onDocumentChange: (kind) => mgr?.markDirty(kind),
      revealSound: pencil,
    })
    mgr = new SketchManager(instance)
    setEngine(instance)
    setManager(mgr)
    mgr.init().catch((err) => {
      console.error('Could not open sketches', err)
      useSketchStore.setState({ saveError: 'Storage unavailable — this sketch will not be saved' })
    })

    // Best-effort save when the tab is hidden or closed (autosave normally lands within 0.4s anyway).
    const flush = () => void mgr?.flush()
    const onVisibility = () => document.visibilityState === 'hidden' && flush()
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
      void mgr?.dispose()
      instance.destroy()
    }
  }, [])

  useEffect(() => {
    pencil.enabled = pencilSoundOn
    if (!pencilSoundOn) pencil.stop()
  }, [pencil, pencilSoundOn])

  // Keyboard shortcuts on the canvas are off while the gallery is open.
  useEffect(() => {
    if (engine) engine.inputSuspended = galleryOpen
  }, [engine, galleryOpen])

  useEffect(() => engine?.setTool(tool), [engine, tool])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2000)
    return () => clearTimeout(t)
  }, [toast])

  const exportImage = useCallback(
    async (format: ImageFormat, transparent: boolean) => {
      if (!engine) return
      try {
        const name = useSketchStore.getState().current?.name
        const ok = await downloadImage(engine.scene.getItems(), { format, transparent }, name)
        setToast(ok ? `Saved ${format === 'jpeg' ? 'JPG' : 'PNG'}` : 'Nothing to save yet — draw something first')
      } catch {
        setToast('Could not save image')
      }
    },
    [engine],
  )

  const reportCopy = useCallback((result: CopyResult, what: string) => {
    const messages: Record<CopyResult, string> = {
      copied: `${what} copied — paste it anywhere`,
      empty: 'Nothing to copy there',
      unsupported: "This browser can't copy images — use Save instead",
      blocked: 'Clipboard access was blocked — use Save instead',
    }
    setToast(messages[result])
  }, [])

  /** ⌘C: copy the selection, or the whole drawing if nothing is selected. */
  const copyImage = useCallback(() => {
    if (!engine) return
    const selected = engine.getSelectedItems()
    const items = selected.length > 0 ? selected : engine.scene.getItems()
    void copyCanvasToClipboard(() => renderToCanvas(items, { format: 'png' })).then((r) =>
      reportCopy(r, selected.length > 0 ? 'Selection' : 'Drawing'),
    )
  }, [engine, reportCopy])

  /** ⇧C / toolbar: drag a rectangle; exactly that area is copied (white background). */
  const copyArea = useCallback(() => {
    if (!engine) return
    if (capturing) {
      engine.cancelAreaCapture()
      return
    }
    const started = engine.startAreaCapture((area: Rect | null) => {
      setCapturing(false)
      if (!area) return
      // Runs inside the pointerup handler, so the clipboard write counts as a user gesture.
      void copyCanvasToClipboard(() =>
        renderToCanvas(engine.scene.getItems(), { format: 'png', region: area }),
      ).then((r) => reportCopy(r, 'Area'))
    })
    if (started) setCapturing(true)
  }, [engine, capturing, reportCopy])

  // Tool, color, size and save shortcuts. Canvas shortcuts (undo, zoom, pan) live in the Engine.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e)) return
      const mod = e.metaKey || e.ctrlKey
      const s = useAppStore.getState()

      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        const g = useSketchStore.getState()
        g.setGalleryOpen(!g.galleryOpen)
        return
      }
      if (useSketchStore.getState().galleryOpen) return

      if (mod && !e.shiftKey && e.key.toLowerCase() === 'c') {
        // Let the browser copy real text selections (e.g. inside an input); otherwise copy the drawing.
        if (window.getSelection()?.toString()) return
        e.preventDefault()
        copyImage()
        return
      }
      if (!mod && !e.altKey && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault()
        copyArea()
        return
      }

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void exportImage(e.shiftKey ? 'jpeg' : 'png', s.exportTransparent)
        return
      }
      if (mod || e.altKey || e.repeat) return

      const key = e.key.toLowerCase()
      if (TOOL_KEYS[key]) s.setTool(TOOL_KEYS[key])
      else if (key === 'p') s.setTool('pen')
      else if (key === '[' || key === ']') {
        s.stepSize(key === '[' ? -1 : 1)
        engine?.applyStyle({ size: useAppStore.getState().size })
      } else if (!e.shiftKey && /^Digit[1-8]$/.test(e.code)) {
        const color = PALETTE[Number(e.code.slice(5)) - 1].value
        s.setColor(color)
        engine?.applyStyle({ color })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exportImage, engine, copyImage, copyArea])

  return (
    <>
      <canvas ref={canvasRef} className="canvas" />
      {textEdit && (
        // Keyed by item id so each edit session gets a fresh editor.
        <TextEditor key={textEdit.id} edit={textEdit} onCommit={(text) => engine?.commitText(text)} />
      )}
      <ToolBar
        onExport={exportImage}
        onStyle={(change) => engine?.applyStyle(change)}
        onCopy={copyImage}
        onCopyArea={copyArea}
        capturing={capturing}
        onAddCurve={(family, params, rainbow, label) => {
          engine?.addCurve(family, params, rainbow)
          setToast(label)
        }}
      />
      {engine && selectedCurve && tool === 'select' && !galleryOpen && (
        <CurvePanel engine={engine} curve={selectedCurve} />
      )}
      {capturing && <div className="hint">Drag over the area to copy · Esc to cancel</div>}
      <div className="bar bar-bottom" onPointerDown={keepCanvasFocus}>
        <button title="Undo (⌘Z)" disabled={!canUndo} onClick={() => engine?.undo()}>
          <UndoIcon />
        </button>
        <button title="Redo (⌘⇧Z)" disabled={!canRedo} onClick={() => engine?.redo()}>
          <UndoIcon flip />
        </button>
        <div className="sep" />
        <button title="Zoom out (⌘−)" onClick={() => engine?.zoomBy(0.8)}>
          −
        </button>
        <button className="zoom-label" title="Reset to 100% (⌘0)" onClick={() => engine?.resetZoom()}>
          {Math.round(zoom * 100)}%
        </button>
        <button title="Zoom in (⌘=)" onClick={() => engine?.zoomBy(1.25)}>
          +
        </button>
        <button className="text-btn" title="Fit to content (⇧1)" onClick={() => engine?.fitToContent()}>
          Fit
        </button>
      </div>
      <SketchBar manager={manager} />
      {galleryOpen && manager && <Gallery manager={manager} />}
      {toast && <div className="toast">{toast}</div>}
    </>
  )
}
