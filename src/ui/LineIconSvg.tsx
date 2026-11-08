import { ICON_DEFS } from '../engine/lineIcons'
import type { IconKind } from '../engine/types'

/** A line icon as inline SVG (picker tiles and the toolbar). */
export function LineIconSvg({ kind, size = 28 }: { kind: IconKind; size?: number }) {
  const def = ICON_DEFS.find((d) => d.kind === kind) ?? ICON_DEFS[0]
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {def.paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}
