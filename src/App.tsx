import { useCallback, useEffect, useRef, useState } from 'react'
import { Engine, type TextEditState } from './engine/Engine'
import { copyCanvasToClipboard, type CopyResult } from './engine/clipboard'
import { downloadImage, renderToCanvas, type ImageFormat } from './engine/export'
import { allImagesReady, ensureImagesLoaded, imageRegistry, prepareImage } from './engine/images'
import { isTypingTarget } from './engine/keys'
import { MermaidError, detectMermaid, mermaidToItems, type MermaidSource } from './engine/mermaid'
import { saveAsset } from './storage/db'
import {
  FILE_EXT,
  SketchFileError,
  buildSketchFile,
  parseSketchFile,
  serializeSketchFile,
  sketchFileName,
} from './storage/sketchFile'
import type { Rect } from './engine/types'
import { BounceSound } from './audio/bounce'
import { BoomSound } from './audio/boom'
import { PencilSound } from './audio/pencil'
import { NoteSound } from './audio/notes'
import { SketchManager, useSketchStore } from './storage/sketches'
import { HIGHLIGHT_PALETTE, PALETTE, useAppStore } from './store'
import { CurvePanel } from './ui/CurvePanel'
import { Gallery } from './ui/Gallery'
import { SelectionBar } from './ui/SelectionBar'
import { SketchBar } from './ui/SketchBar'
import { UndoIcon } from './ui/icons'
import { TextEditor } from './ui/TextEditor'
import { TextBar } from './ui/TextBar'
import { TOOL_KEYS, ToolBar, keepCanvasFocus } from './ui/ToolBar'
import { BallBar } from './ui/BallBar'
import { StickyBar } from './ui/StickyBar'
import { MarbleBar } from './ui/MarbleBar'
import { MermaidDialog } from './ui/MermaidDialog'
import { FastTooltips } from './ui/FastTooltips'

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [engine, setEngine] = useState<Engine | null>(null)
  const [manager, setManager] = useState<SketchManager | null>(null)
  const galleryOpen = useSketchStore((s) => s.galleryOpen)
  const [toast, setToast] = useState<string | null>(null)
  const [textEdit, setTextEdit] = useState<TextEditState | null>(null)
  const [capturing, setCapturing] = useState(false)
  const [dragging, setDragging] = useState(false)
  /** The "From Mermaid code" window: its starting code, and what was wrong with it (after a failed paste). */
  const [mermaid, setMermaid] = useState<{ code: string; error: string } | null>(null)
  const selectionCount = useAppStore((s) => s.selectionCount)
  const tool = useAppStore((s) => s.tool)
  const canUndo = useAppStore((s) => s.canUndo)
  const canRedo = useAppStore((s) => s.canRedo)
  const zoom = useAppStore((s) => s.zoom)
  const selectedCurve = useAppStore((s) => s.selectedCurve)
  const cropping = useAppStore((s) => s.cropping)
  const pencilSoundOn = useAppStore((s) => s.pencilSound)
  const [pencil] = useState(() => new PencilSound())
  const [bounce] = useState(() => new BounceSound())
  const [boom] = useState(() => new BoomSound())
  const [notes] = useState(() => new NoteSound())

  useEffect(() => {
    let mgr: SketchManager | null = null
    const instance = new Engine(canvasRef.current!, {
      getBrush: () => {
        const { color, size, tool, highlightColor } = useAppStore.getState()
        return { color: tool === 'highlighter' ? highlightColor : color, size }
      },
      getTextStyle: () => {
        const { textSize, textBold } = useAppStore.getState()
        return { fontSize: textSize, bold: textBold }
      },
      onStateChange: (state) => useAppStore.getState().setEngineState(state),
      onTextEdit: setTextEdit,
      onRequestTool: (tool) => useAppStore.getState().setTool(tool),
      getFlowStyle: () => {
        const { nodeShape, connectorRouting } = useAppStore.getState()
        return { shape: nodeShape, routing: connectorRouting }
      },
      isSketchy: () => useAppStore.getState().sketchy,
      getIconKind: () => useAppStore.getState().iconKind,
      getStickyColor: () => useAppStore.getState().stickyColor,
      getBallBounce: () => useAppStore.getState().ballBounce,
      getMarbleTool: () => useAppStore.getState().marbleTool,
      onDocumentChange: (kind) => mgr?.markDirty(kind),
      revealSound: pencil,
      ballSound: bounce,
      cannonSound: boom,
      isMusical: () => useAppStore.getState().musicalLines,
      noteSound: notes,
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
    bounce.enabled = pencilSoundOn
    boom.enabled = pencilSoundOn
    notes.enabled = pencilSoundOn
    if (!pencilSoundOn) pencil.stop()
  }, [pencil, bounce, boom, notes, pencilSoundOn])

  // Keyboard shortcuts on the canvas are off while a window (gallery, Mermaid code) is open.
  useEffect(() => {
    if (engine) engine.inputSuspended = galleryOpen || mermaid !== null
  }, [engine, galleryOpen, mermaid])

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

  /** Save the whole sketch (drawing, view, pictures) to a file that can be opened again later. */
  const saveSketchFile = useCallback(async () => {
    if (!engine) return
    try {
      const name = useSketchStore.getState().current?.name ?? 'sketch'
      const file = await buildSketchFile(name, engine.scene.getItems(), engine.getCamera())
      const blob = new Blob([serializeSketchFile(file)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = sketchFileName(name)
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setToast(`Saved ${sketchFileName(name)}`)
    } catch (err) {
      console.error('Could not save sketch file', err)
      setToast('Could not save the sketch file')
    }
  }, [engine])

  /** Open a sketch file as a new sketch. */
  const openSketchFile = useCallback(
    async (file: File) => {
      if (!manager) return
      try {
        const opened = parseSketchFile(await file.text())
        await manager.importSketch(opened)
        setToast(opened.skipped ? `Opened "${opened.name}" — ${opened.skipped} damaged item(s) skipped` : `Opened "${opened.name}"`)
      } catch (err) {
        setToast(err instanceof SketchFileError ? err.message : 'Could not open that file')
      }
    },
    [manager],
  )

  const pickSketchFile = useCallback(() => fileInputRef.current?.click(), [])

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
  const copyImage = useCallback(async () => {
    if (!engine) return
    const selected = engine.getSelectedItems()
    const items = selected.length > 0 ? selected : engine.scene.getItems()
    // Pictures are normally loaded already; if not, wait for them (rare) before rendering.
    if (!allImagesReady(items)) await ensureImagesLoaded(items)
    const result = await copyCanvasToClipboard(() => renderToCanvas(items, { format: 'png' }))
    reportCopy(result, selected.length > 0 ? 'Selection' : 'Drawing')
  }, [engine, reportCopy])

  /** Store pasted/dropped pictures, then add them to the canvas as one undo step. */
  const importImages = useCallback(
    async (blobs: Blob[], at?: [number, number]) => {
      if (!engine || blobs.length === 0) return
      const added: { assetId: string; width: number; height: number }[] = []
      let unreadable = 0
      let storageFailed = false
      for (const blob of blobs) {
        let img
        try {
          img = await prepareImage(blob)
        } catch {
          unreadable++
          continue
        }
        try {
          // Stored before the item exists, so autosave never references a missing picture.
          await saveAsset({ id: img.id, blob: img.blob, width: img.width, height: img.height, createdAt: Date.now() })
        } catch (err) {
          console.error('Could not store image', err)
          storageFailed = true
          continue
        }
        imageRegistry.put(img.id, img.bitmap)
        added.push({ assetId: img.id, width: img.width, height: img.height })
      }
      engine.addImages(added, at)
      if (storageFailed) setToast('Could not store the image — storage may be full')
      else if (unreadable) setToast(added.length ? 'Some files were not images and were skipped' : "That file isn't an image this browser can read")
      else setToast(added.length === 1 ? 'Image added' : `${added.length} images added`)
    },
    [engine],
  )

  /** Turn Mermaid code into boxes and arrows on the canvas. Returns what went wrong, or null. */
  const addMermaid = useCallback(
    (source: MermaidSource): string | null => {
      try {
        if (!engine?.insertDiagram(mermaidToItems(source))) return 'Finish what you are drawing first'
        setToast('Diagram added — every box and arrow can be edited')
        return null
      } catch (err) {
        if (err instanceof MermaidError) return err.message
        console.error('Could not convert Mermaid code', err)
        return 'Could not turn this code into a diagram'
      }
    },
    [engine],
  )

  // ⌘V pastes images and Mermaid code; dropping image files onto the window adds them where they land.
  useEffect(() => {
    const isTextField = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.isContentEditable || t.tagName === 'TEXTAREA' || (t instanceof HTMLInputElement && !['checkbox', 'range', 'color'].includes(t.type)))
    const imagesIn = (list: FileList | undefined | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false

    const onPaste = (e: ClipboardEvent) => {
      if (isTextField(e.target) || useSketchStore.getState().galleryOpen || mermaid) return
      e.preventDefault()
      const files = imagesIn(e.clipboardData?.files)
      if (files.length === 0) {
        const text = e.clipboardData?.getData('text/plain') ?? ''
        const source = detectMermaid(text)
        if (!source) {
          setToast('Nothing to paste — copy an image or Mermaid code first')
          return
        }
        // Something wrong in the code: show it, so it can be fixed right there.
        const error = addMermaid(source)
        if (error) setMermaid({ code: text, error })
        return
      }
      void importImages(files)
    }
    let depth = 0 // dragenter/leave fire for every child element; count to know when we really left
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault() // allow dropping (and stop the browser from opening the file)
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      if (useSketchStore.getState().galleryOpen) return
      const files = [...(e.dataTransfer?.files ?? [])]
      const sketch = files.find((f) => f.name.toLowerCase().endsWith(`.${FILE_EXT}`))
      if (sketch) {
        void openSketchFile(sketch)
        return
      }
      if (files.length) void importImages(files, [e.clientX, e.clientY])
    }
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [importImages, openSketchFile, addMermaid, mermaid])

  /** ⇧C / toolbar: drag a rectangle; exactly that area is copied (white background). */
  const clearScreen = useCallback(() => {
    const cleared = engine?.clearScreen()
    if (cleared === 'drawing') setToast('Cleared — ⌘Z brings the drawing back')
    else if (cleared === 'toys') setToast('Cleared')
  }, [engine])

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
      if (isTypingTarget(e) || mermaid) return
      const mod = e.metaKey || e.ctrlKey
      const s = useAppStore.getState()

      if (mod && e.shiftKey && e.code === 'KeyO') {
        e.preventDefault()
        pickSketchFile()
        return
      }
      if (mod && e.altKey && e.code === 'KeyS') {
        e.preventDefault()
        void saveSketchFile()
        return
      }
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
        void copyImage()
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
      if (e.shiftKey && e.code === 'KeyH') {
        const sketchy = !s.sketchy
        s.setSketchy(sketchy)
        engine?.applyStyle({ sketchy })
        return
      }

      const key = e.key.toLowerCase()
      if (TOOL_KEYS[key]) s.setTool(TOOL_KEYS[key])
      else if (key === 'd' && !e.shiftKey) engine?.dropItems()
      else if (key === 'x' && !e.shiftKey) clearScreen()
      else if (key === '[' || key === ']') {
        s.stepSize(key === '[' ? -1 : 1)
        engine?.applyStyle({ size: useAppStore.getState().size })
      } else if (!e.shiftKey && /^Digit[1-8]$/.test(e.code)) {
        const palette: readonly { value: string }[] = s.tool === 'highlighter' ? HIGHLIGHT_PALETTE : PALETTE
        const color = palette[Number(e.code.slice(5)) - 1]?.value
        if (color) {
          s.setColor(color)
          engine?.applyStyle({ color })
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exportImage, engine, copyImage, copyArea, pickSketchFile, saveSketchFile, clearScreen, mermaid])

  return (
    <>
      <canvas ref={canvasRef} className="canvas" />
      {textEdit && (
        // Keyed by item id so each edit session gets a fresh editor.
        <TextEditor
          key={textEdit.id}
          edit={textEdit}
          onCommit={(text) => engine?.commitText(text)}
          onToggleBold={() => {
            const bold = !textEdit.bold
            useAppStore.getState().setTextBold(bold)
            engine?.setTextStyle({ bold })
          }}
        />
      )}
      <ToolBar
        onExport={exportImage}
        onStyle={(change) => engine?.applyStyle(change)}
        onCopy={copyImage}
        onCopyArea={copyArea}
        onSaveFile={saveSketchFile}
        onOpenFile={pickSketchFile}
        capturing={capturing}
        onDrop={() => engine?.dropItems()}
        onClear={clearScreen}
        onMermaid={() => setMermaid({ code: '', error: '' })}
        onInsertStamp={(items) => engine?.insertItems(items)}
        onAddCurve={(family, params, rainbow, label) => {
          engine?.addCurve(family, params, rainbow)
          setToast(label)
        }}
      />
      {engine && selectionCount > 0 && tool === 'select' && !galleryOpen && !textEdit && (
        <SelectionBar engine={engine} count={selectionCount} onToast={setToast} />
      )}
      <FastTooltips />
      {dragging && <div className="drop-hint">Drop an image to add it, or a sketch file to open it</div>}
      {engine && selectedCurve && tool === 'select' && !galleryOpen && (
        <CurvePanel engine={engine} curve={selectedCurve} />
      )}
      {capturing && <div className="hint">Drag over the area to copy · Esc to cancel</div>}
      {cropping && <div className="hint">Drag over the picture to keep that part · Esc to cancel</div>}
      {tool === 'sticky' && !capturing && !galleryOpen && (
        <>
          <div className="hint">Click to add a sticky note and start typing · drag to make a bigger one</div>
          <StickyBar />
        </>
      )}
      {tool === 'ball' && !capturing && (
        <div className="hint">Click to drop a ball · drag and let go to throw · Esc clears</div>
      )}
      {tool === 'ball' && !capturing && !galleryOpen && <BallBar />}
      {engine && (tool === 'text' || textEdit?.align === 'left') && !capturing && !galleryOpen && (
        // While typing, the buttons show (and change) the text being typed.
        <TextBar engine={engine} editing={textEdit?.align === 'left' ? textEdit : null} />
      )}
      {tool === 'marble' && !capturing && (
        <div className="hint">Drag to draw ramps and cups · click empty space to add the part picked below · drag a part to move it, click it to remove · Esc clears marbles</div>
      )}
      {engine && tool === 'marble' && !capturing && !galleryOpen && <MarbleBar engine={engine} />}
      {tool === 'laser' && !capturing && <div className="hint">Laser pointer · draw to point things out — the red ink fades away by itself</div>}
      {tool === 'paddle' && !capturing && (
        <div className="hint">Move the paddle with the mouse or ← → · Space launches the ball · pop everything! · Esc ends</div>
      )}
      {tool === 'cannon' && !capturing && (
        <div className="hint">
          Click to place the cannon · drag from it to aim · click it or press Enter to fire · ←→ angle · ↑↓ power
        </div>
      )}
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
      {galleryOpen && manager && <Gallery manager={manager} onOpenFile={pickSketchFile} />}
      {mermaid && (
        <MermaidDialog
          initialCode={mermaid.code}
          initialError={mermaid.error}
          onClose={() => setMermaid(null)}
          onAdd={(code) => {
            const source = detectMermaid(code)
            if (!source) return 'Start with "flowchart TD", "stateDiagram-v2" or "sequenceDiagram"'
            const error = addMermaid(source)
            if (!error) setMermaid(null)
            return error
          }}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept={`.${FILE_EXT},application/json`}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = '' // allow opening the same file again
          if (file) void openSketchFile(file)
        }}
      />
      {toast && <div className="toast">{toast}</div>}
    </>
  )
}
