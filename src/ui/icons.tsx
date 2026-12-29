import type { ReactNode } from 'react'

function Icon({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden
    >
      {children}
    </svg>
  )
}

export const SelectIcon = () => (
  <Icon>
    <path d="M4.04 4.65a.5.5 0 0 1 .61-.61l15.4 5.89a.5.5 0 0 1-.04.95l-6.32 1.62a1.5 1.5 0 0 0-1.08 1.08l-1.62 6.32a.5.5 0 0 1-.95.04z" />
  </Icon>
)

export const PenIcon = () => (
  <Icon>
    <path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z" />
    <path d="m15 5 4 4" />
  </Icon>
)

/** Chisel-tip marker over a wide stripe. */
export const HighlighterIcon = () => (
  <Icon>
    <path d="m9 11-6 6v3h9l3-3" />
    <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
  </Icon>
)

/** Pen with a small clean circle and square: draw roughly, get neat shapes. */
export const ShapePenIcon = () => (
  <Icon>
    <path d="M21.2 9.8a1 1 0 0 0-2.8-2.8L9.5 15.9 8 20l4.1-1.5z" />
    <circle cx="6" cy="6" r="3.2" />
    <rect x="12.5" y="2.8" width="6" height="6" rx="0.5" />
  </Icon>
)

export const EraserIcon = () => (
  <Icon>
    <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
    <path d="M22 21H7" />
    <path d="m5 11 9 9" />
  </Icon>
)

export const DownloadIcon = () => (
  <Icon>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
    <path d="M12 15V3" />
  </Icon>
)

export const UndoIcon = ({ flip = false }: { flip?: boolean }) => (
  <Icon style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Icon>
)

export const LineIcon = () => (
  <Icon>
    <path d="M5 19 19 5" />
  </Icon>
)

export const ArrowIcon = () => (
  <Icon>
    <path d="M5 19 19 5" />
    <path d="M9 5h10v10" />
  </Icon>
)

export const RectIcon = () => (
  <Icon>
    <rect x="4" y="5" width="16" height="14" rx="1.5" />
  </Icon>
)

export const EllipseIcon = () => (
  <Icon>
    <ellipse cx="12" cy="12" rx="9" ry="7" />
  </Icon>
)

export const TextIcon = () => (
  <Icon>
    <path d="M5 7V5h14v2" />
    <path d="M12 5v14" />
    <path d="M9 19h6" />
  </Icon>
)

export const GridIcon = () => (
  <Icon>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </Icon>
)

export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Icon>
)

export const TrashIcon = () => (
  <Icon>
    <path d="M3 6h18" />
    <path d="M8 6V4h8v2" />
    <path d="M19 6l-1 14H6L5 6" />
  </Icon>
)

export const EditIcon = () => (
  <Icon>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Icon>
)

export const CloseIcon = () => (
  <Icon>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </Icon>
)

export const CopyAreaIcon = () => (
  <Icon>
    <path d="M3 7V5a2 2 0 0 1 2-2h2" />
    <path d="M17 3h2a2 2 0 0 1 2 2v2" />
    <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
    <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Icon>
)

export const FlowerIcon = () => (
  <Icon>
    {[0, 72, 144, 216, 288].map((a) => (
      <ellipse key={a} cx="12" cy="7" rx="2.6" ry="4.6" transform={`rotate(${a} 12 12)`} />
    ))}
    <circle cx="12" cy="12" r="1.6" />
  </Icon>
)

export const DiceIcon = () => (
  <Icon>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <circle cx="9" cy="9" r="0.6" fill="currentColor" />
    <circle cx="15" cy="15" r="0.6" fill="currentColor" />
    <circle cx="15" cy="9" r="0.6" fill="currentColor" />
    <circle cx="9" cy="15" r="0.6" fill="currentColor" />
  </Icon>
)

export const PlayIcon = () => (
  <Icon>
    <path d="M7 5v14l11-7z" />
  </Icon>
)

export const FrontIcon = () => (
  <Icon>
    <rect x="8" y="8" width="12" height="12" rx="2" fill="currentColor" fillOpacity="0.25" />
    <path d="M4 16V6a2 2 0 0 1 2-2h10" />
  </Icon>
)

export const BackIcon = () => (
  <Icon>
    <rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" fillOpacity="0.25" />
    <path d="M20 8v10a2 2 0 0 1-2 2H8" />
  </Icon>
)

export const DuplicateIcon = () => (
  <Icon>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M4 16V6a2 2 0 0 1 2-2h10" />
  </Icon>
)

export const FlowIcon = () => (
  <Icon>
    <rect x="2.5" y="4" width="8" height="6" rx="1.2" />
    <rect x="13.5" y="14" width="8" height="6" rx="1.2" />
    <path d="M6.5 10v7h5" />
    <path d="m10 15 2 2-2 2" />
  </Icon>
)

export const ProcessIcon = () => (
  <Icon>
    <rect x="3" y="6" width="18" height="12" rx="1.5" />
  </Icon>
)

export const DecisionIcon = () => (
  <Icon>
    <path d="M12 3 21 12 12 21 3 12z" />
  </Icon>
)

export const TerminalIcon = () => (
  <Icon>
    <rect x="2.5" y="7" width="19" height="10" rx="5" />
  </Icon>
)

export const ElbowIcon = () => (
  <Icon>
    <path d="M4 6h8v12h6" />
    <path d="m16 15 3 3-3 3" />
  </Icon>
)

export const StraightIcon = () => (
  <Icon>
    <path d="M4 18 18 6" />
    <path d="M12 6h6v6" />
  </Icon>
)

/** Hand-drawn look: a wobbly, double-stroked box. */
export const SketchyIcon = () => (
  <Icon>
    <path d="M4.5 5.5c4.5-.8 10-.6 15 .2M19.2 4.8c.6 4.5.5 9.6-.3 14.4M20 18.6c-5 .7-10.3.6-15.6-.3M5.2 19.3c-.8-4.6-.9-9.3-.3-14.6" />
    <path d="M3.6 6.4c5.4-.3 11.2-.2 16.6.3" opacity=".5" />
  </Icon>
)

export const CurvedIcon = () => (
  <Icon>
    <path d="M4 18C5 9 12 6 18 6" />
    <path d="M14 3l4 3-3 4" />
  </Icon>
)

export const BallIcon = () => (
  <Icon>
    <circle cx="14" cy="14" r="6" />
    <path d="M4 4l3 3M3 9h3M9 3v3" />
  </Icon>
)

export const FillIcon = () => (
  <Icon>
    <path d="M11 3 3.5 10.5a1.5 1.5 0 0 0 0 2.1l5.9 5.9a1.5 1.5 0 0 0 2.1 0L19 11z" />
    <path d="M8 6.5 5 3.5" />
    <path d="M19 11c1.5 2 2.5 3.5 2.5 4.7a2 2 0 0 1-4 0c0-1.2 1-2.7 1.5-4.7z" />
  </Icon>
)

/* Gravity: two shapes stacked on the ground with a down arrow. */
export const DropIcon = () => (
  <Icon>
    <path d="M3 21h18" />
    <rect x="5" y="14" width="8" height="7" rx="1" />
    <circle cx="9" cy="10.5" r="3" />
    <path d="M18 3v10M15 10l3 3 3-3" />
  </Icon>
)

/* Clear screen: a burst — pieces flying out from the middle. */
export const ClearIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="2.5" />
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
  </Icon>
)

export const CannonIcon = () => (
  <Icon>
    <path d="M5 14 17 6l2 3-11 9" />
    <circle cx="8" cy="17" r="3" />
    <path d="M20 3l1-1M21 6h1.5M18 2.5V1" />
  </Icon>
)

/* Paddle game: a ball flying up from a paddle. */
export const PaddleIcon = () => (
  <Icon>
    <rect x="3" y="18" width="12" height="3" rx="1.5" />
    <circle cx="16" cy="8" r="2.5" />
    <path d="M14 12.5 11 17" strokeDasharray="1.5 2" />
  </Icon>
)

/* Align: a guide line on one edge with two bars of different lengths touching it. */
export const AlignLeftIcon = () => (
  <Icon>
    <path d="M4 3v18" />
    <rect x="8" y="6" width="12" height="4" rx="1" />
    <rect x="8" y="14" width="7" height="4" rx="1" />
  </Icon>
)

export const AlignRightIcon = () => (
  <Icon>
    <path d="M20 3v18" />
    <rect x="4" y="6" width="12" height="4" rx="1" />
    <rect x="9" y="14" width="7" height="4" rx="1" />
  </Icon>
)

export const AlignTopIcon = () => (
  <Icon>
    <path d="M3 4h18" />
    <rect x="6" y="8" width="4" height="12" rx="1" />
    <rect x="14" y="8" width="4" height="7" rx="1" />
  </Icon>
)

export const AlignBottomIcon = () => (
  <Icon>
    <path d="M3 20h18" />
    <rect x="6" y="4" width="4" height="12" rx="1" />
    <rect x="14" y="9" width="4" height="7" rx="1" />
  </Icon>
)

/** Preview of a line end: a line with the head at its right end (`flip` mirrors it for "start"). */
export function HeadIcon({ kind, flip }: { kind: import('../engine/types').LineHead; flip?: boolean }) {
  return (
    <Icon style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      {kind === 'triangle' ? (
        <>
          <path d="M3 12h12" />
          <path d="M21 12l-6-4.5v9z" fill="currentColor" />
        </>
      ) : kind === 'dot' ? (
        <>
          <path d="M3 12h14" />
          <circle cx="19" cy="12" r="3" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M3 12h18" />
          {kind === 'arrow' && <path d="M15.5 6.5 21 12l-5.5 5.5" />}
          {kind === 'bar' && <path d="M21 6v12" />}
        </>
      )}
    </Icon>
  )
}

/** The Icon tool's toolbar glyph: a little person in a frame. */
export const IconToolIcon = () => (
  <Icon>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <circle cx="12" cy="10" r="2.6" />
    <path d="M7 18c.8-2.4 2.6-3.6 5-3.6s4.2 1.2 5 3.6" />
  </Icon>
)

export const OpenFileIcon = () => (
  <Icon>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Icon>
)

export const AlignCenterXIcon = () => (
  <Icon>
    <path d="M12 3v18" />
    <rect x="5" y="6" width="14" height="4" rx="1" />
    <rect x="8" y="14" width="8" height="4" rx="1" />
  </Icon>
)

export const AlignCenterYIcon = () => (
  <Icon>
    <path d="M3 12h18" />
    <rect x="6" y="5" width="4" height="14" rx="1" />
    <rect x="14" y="8" width="4" height="8" rx="1" />
  </Icon>
)

/* Play drawer: a game controller. */
export const GameIcon = () => (
  <Icon>
    <path d="M6 7h12a4 4 0 0 1 3.9 4.9l-1.1 5a2.5 2.5 0 0 1-4.3 1.2L14.4 16H9.6l-2.1 2.1a2.5 2.5 0 0 1-4.3-1.2l-1.1-5A4 4 0 0 1 6 7z" />
    <path d="M7 10.5v3M5.5 12h3" />
    <circle cx="16" cy="11" r="0.6" fill="currentColor" />
    <circle cx="17.5" cy="13" r="0.6" fill="currentColor" />
  </Icon>
)

/* Marble run: a hopper dropping a marble onto a ramp. */
export const MarbleIcon = () => (
  <Icon>
    <path d="M4 3h8l-3 4v2H7V7z" />
    <circle cx="8" cy="13" r="2" />
    <path d="M3 17l18 4" />
  </Icon>
)

/* Laser pointer: a glowing dot with a short fading trail. */
export const LaserIcon = () => (
  <Icon>
    <path d="M3 18c3-1 4-6 8-7" strokeDasharray="2 2.5" />
    <circle cx="16" cy="9" r="2.5" fill="currentColor" />
    <path d="M16 3v1.5M21.5 9H20M19.9 5.1l-1 1M19.9 12.9l-1-1" />
  </Icon>
)

/* Musical lines: a note. */
export const MusicIcon = () => (
  <Icon>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="17.5" cy="16" r="2.5" />
  </Icon>
)

export const BulletListIcon = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <circle cx="5" cy="6" r="1" fill="currentColor" />
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <circle cx="5" cy="18" r="1" fill="currentColor" />
  </Icon>
)

export const NumberListIcon = () => (
  <Icon>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="M4 4.5l1.5-1v5" strokeWidth="1.5" />
    <path d="M3.8 14.2c.3-.8 2.6-.9 2.4.6-.1.8-2.4 2-2.4 3.2h2.6" strokeWidth="1.5" />
  </Icon>
)

/** Square note with a folded corner. */
export const StickyIcon = () => (
  <Icon>
    <path d="M15 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10z" />
    <path d="M15 21v-4a2 2 0 0 1 2-2h4" />
  </Icon>
)

/** Rubber stamp. */
export const StampIcon = () => (
  <Icon>
    <path d="M9 13V9.5a3 3 0 1 1 6 0V13" />
    <path d="M4 17a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v1H4z" />
    <path d="M5 21h14" />
  </Icon>
)

export const CropIcon = () => (
  <Icon>
    <path d="M6 2v14a2 2 0 0 0 2 2h14" />
    <path d="M18 22V8a2 2 0 0 0-2-2H2" />
  </Icon>
)

/** Crop frame with a back arrow: show the whole picture again. */
export const UncropIcon = () => (
  <Icon>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </Icon>
)

export const CodeIcon = () => (
  <Icon>
    <path d="m8 7-5 5 5 5" />
    <path d="m16 7 5 5-5 5" />
  </Icon>
)
