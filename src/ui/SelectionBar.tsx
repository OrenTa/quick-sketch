import { useRef, type JSX } from 'react'
import type { AlignEdge } from '../engine/align'
import type { Engine } from '../engine/Engine'
import type { LineRoute } from '../engine/types'
import { FILL_PALETTE, useAppStore } from '../store'
import { useStampStore } from '../storage/stamps'
import { HeadPicker } from './HeadPicker'
import { TextStyleButtons } from './TextBar'
import { NODE_SHAPES } from './FlowMenu'
import {
  AlignBottomIcon,
  AlignCenterXIcon,
  AlignCenterYIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignTopIcon,
  BackIcon,
  CropIcon,
  StampIcon,
  UncropIcon,
  CurvedIcon,
  DuplicateIcon,
  ElbowIcon,
  FrontIcon,
  StraightIcon,
  TrashIcon,
} from './icons'
import { keepCanvasFocus } from './ToolBar'

const ROUTES: { route: LineRoute; label: string; icon: () => JSX.Element }[] = [
  { route: 'straight', label: 'Straight line', icon: StraightIcon },
  { route: 'curve', label: 'Curved line', icon: CurvedIcon },
  { route: 'elbow', label: 'Broken line (right angles)', icon: ElbowIcon },
]

const ALIGN: { edge: AlignEdge; label: string; keys: string; icon: () => JSX.Element }[] = [
  { edge: 'left', label: 'Align left', keys: '⌥A', icon: AlignLeftIcon },
  { edge: 'centerX', label: 'Center horizontally (same middle line, left-right)', keys: '⌥C', icon: AlignCenterXIcon },
  { edge: 'right', label: 'Align right', keys: '⌥D', icon: AlignRightIcon },
  { edge: 'top', label: 'Align top', keys: '⌥W', icon: AlignTopIcon },
  { edge: 'centerY', label: 'Center vertically (same middle line, up-down)', keys: '⌥V', icon: AlignCenterYIcon },
  { edge: 'bottom', label: 'Align bottom', keys: '⌥S', icon: AlignBottomIcon },
]

/** Actions for the current selection (top-right), plus box-shape / arrow-style buttons for flowcharts. */
export function SelectionBar({ engine, count, onToast }: { engine: Engine; count: number; onToast(msg: string): void }) {
  const hasNodes = useAppStore((s) => s.selectionHasNodes)
  const route = useAppStore((s) => s.selectionRoute)
  const fillable = useAppStore((s) => s.selectionFillable)
  const heads = useAppStore((s) => s.selectionHeads)
  const text = useAppStore((s) => s.selectionText)
  const image = useAppStore((s) => s.selectionImage)
  const opacityGesture = useRef('opacity')
  const cropping = useAppStore((s) => s.cropping)
  const saveStamp = async () => {
    const ok = await useStampStore.getState().add(engine.getSelectedItems())
    onToast(ok ? 'Saved as a stamp — find it under the stamp button in the toolbar' : "Couldn't save the stamp (browser storage is full)")
  }
  return (
    <div className="bar selection-bar" onPointerDown={keepCanvasFocus}>
      <span className="selection-count">{count === 1 ? '1 item' : `${count} items`}</span>
      <div className="sep" />
      {hasNodes && (
        <>
          {NODE_SHAPES.map(({ shape, label, icon: ShapeIcon }) => (
            <button key={shape} title={`Make box: ${label}`} onClick={() => engine.setNodeShape(shape)}>
              <ShapeIcon />
            </button>
          ))}
          <div className="sep" />
        </>
      )}
      {route && (
        <>
          {ROUTES.map(({ route: r, label, icon: RouteIcon }) => (
            <button key={r} className={route.value === r ? 'active' : ''} title={label} onClick={() => engine.setLineRoute(r)}>
              <RouteIcon />
            </button>
          ))}
          <div className="sep" />
        </>
      )}
      {text && (
        <>
          <TextStyleButtons engine={engine} fontSize={text.fontSize} bold={text.bold} list={text.list} />
          <div className="sep" />
        </>
      )}
      {heads && (
        <>
          <HeadPicker which="start" value={heads.start} onPick={(start) => engine.setLineHeads({ start })} />
          <HeadPicker which="end" value={heads.end} onPick={(end) => engine.setLineHeads({ end })} />
          <div className="sep" />
        </>
      )}
      {fillable && (
        <>
          <span className="selection-count">Fill</span>
          <button className="swatch fill-none" title="No fill" onClick={() => engine.applyStyle({ fill: null })}>
            <span />
          </button>
          {FILL_PALETTE.map((p) => (
            <button key={p.value} className="swatch" title={`Fill: ${p.name}`} onClick={() => engine.applyStyle({ fill: p.value })}>
              <span style={{ background: p.value }} />
            </button>
          ))}
          <label className="swatch custom" title="Custom fill color">
            <span />
            <input type="color" defaultValue="#d0ebff" onChange={(e) => engine.applyStyle({ fill: e.target.value })} />
          </label>
          <div className="sep" />
        </>
      )}
      {image && (
        <>
          {image.single && (
            <button className={cropping ? 'active' : ''} title="Crop — drag over the part of the picture to keep" onClick={() => (cropping ? engine.cancelAreaCapture() : engine.startCrop())}>
              <CropIcon />
            </button>
          )}
          {image.cropped && (
            <button title="Show the whole picture again" onClick={() => engine.resetCrop()}>
              <UncropIcon />
            </button>
          )}
          <span className="selection-count">Opacity</span>
          <input
            type="range"
            className="image-opacity"
            aria-label="Picture opacity"
            title="How see-through the picture is"
            min={0.05}
            max={1}
            step={0.05}
            value={image.opacity ?? 1}
            onPointerDown={() => (opacityGesture.current = `opacity-${Date.now()}`)}
            onChange={(e) => engine.setImageOpacity(Number(e.target.value), opacityGesture.current)}
          />
          <div className="sep" />
        </>
      )}
      {count >= 2 && (
        <>
          {ALIGN.map(({ edge, label, keys, icon: AlignIcon }) => (
            <button key={edge} title={`${label} (${keys})`} onClick={() => engine.alignSelection(edge)}>
              <AlignIcon />
            </button>
          ))}
          <div className="sep" />
        </>
      )}
      <button title="Bring to front (⌘⇧])" onClick={() => engine.arrangeSelection('front')}>
        <FrontIcon />
      </button>
      <button title="Send to back (⌘⇧[)" onClick={() => engine.arrangeSelection('back')}>
        <BackIcon />
      </button>
      <button title="Save as a stamp, to add again in any sketch" onClick={() => void saveStamp()}>
        <StampIcon />
      </button>
      <button title="Duplicate (⌘D)" onClick={() => engine.duplicateSelection()}>
        <DuplicateIcon />
      </button>
      <button title="Delete (⌫)" onClick={() => engine.deleteSelection()}>
        <TrashIcon />
      </button>
    </div>
  )
}
