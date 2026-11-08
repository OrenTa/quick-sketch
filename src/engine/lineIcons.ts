import { scaleBySize } from './sizeScale'
import type { IconItem, IconKind } from './types'

/**
 * Simple line icons for architecture / flow diagrams. Each is a few SVG path strings on a
 * 24 × 24 grid (stroke only), drawn with Path2D so they stay crisp at any zoom.
 */

function gearPath(): string {
  const teeth = 8
  const cx = 12
  const cy = 12
  const rIn = 6.8
  const rOut = 9.4
  const pts: [number, number][] = []
  const at = (r: number, deg: number): [number, number] => {
    const a = (deg * Math.PI) / 180
    return [+(cx + r * Math.cos(a)).toFixed(2), +(cy + r * Math.sin(a)).toFixed(2)]
  }
  for (let i = 0; i < teeth; i++) {
    const c = (i * 360) / teeth
    pts.push(at(rIn, c - 14), at(rOut, c - 9), at(rOut, c + 9), at(rIn, c + 14))
  }
  return `M${pts.map(([x, y]) => `${x} ${y}`).join('L')}Z`
}

export const ICON_DEFS: { kind: IconKind; label: string; paths: string[] }[] = [
  {
    kind: 'user',
    label: 'User',
    paths: ['M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z'],
  },
  {
    kind: 'users',
    label: 'Team',
    paths: [
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
      'M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
      'M22 21v-2a4 4 0 0 0-3-3.87',
      'M16 3.13a4 4 0 0 1 0 7.75',
    ],
  },
  {
    kind: 'enterprise',
    label: 'Enterprise',
    paths: [
      'M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17',
      'M15 9h4a1 1 0 0 1 1 1v11',
      'M2 21h20',
      'M8 7h3',
      'M8 11h3',
      'M8 15h3',
      'M17.5 13.5h.01',
      'M17.5 17h.01',
    ],
  },
  {
    kind: 'server',
    label: 'Server',
    paths: [
      'M4 3h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z',
      'M4 13h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z',
      'M6.5 7h.01',
      'M6.5 17h.01',
      'M11 7h6',
      'M11 17h6',
    ],
  },
  {
    kind: 'database',
    label: 'Database',
    paths: [
      'M21 5c0 1.66-4.03 3-9 3S3 6.66 3 5s4.03-3 9-3 9 1.34 9 3z',
      'M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5',
      'M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3',
    ],
  },
  {
    kind: 'cloud',
    label: 'Cloud',
    paths: ['M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z'],
  },
  {
    kind: 'backend',
    label: 'Backend',
    paths: ['M8 7l-5 5 5 5', 'M16 7l5 5-5 5', 'M14 4l-4 16'],
  },
  {
    kind: 'browser',
    label: 'Frontend',
    paths: [
      'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
      'M2 9h20',
      'M5.5 6.5h.01',
      'M8.5 6.5h.01',
    ],
  },
  {
    kind: 'mobile',
    label: 'Mobile',
    paths: ['M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z', 'M12 18h.01'],
  },
  {
    kind: 'laptop',
    label: 'Laptop',
    paths: ['M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1z', 'M2 19h20'],
  },
  {
    kind: 'gear',
    label: 'Service',
    paths: [gearPath(), 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],
  },
  {
    kind: 'lock',
    label: 'Security',
    paths: ['M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M7 11V7a5 5 0 0 1 10 0v4'],
  },
  {
    kind: 'globe',
    label: 'Internet',
    paths: [
      'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
      'M2 12h20',
      'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
    ],
  },
  {
    kind: 'mail',
    label: 'Email',
    paths: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M22 7l-10 6L2 7'],
  },
  {
    kind: 'file',
    label: 'Document',
    paths: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M8 13h8', 'M8 17h6'],
  },
  {
    kind: 'api',
    label: 'API',
    paths: [
      'M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1',
      'M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1',
    ],
  },
  {
    kind: 'shield',
    label: 'Shield',
    paths: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  },
  {
    kind: 'key',
    label: 'Key',
    paths: ['M12 15.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z', 'M10.7 12.3L21 2', 'M18 5l3 3', 'M15 8l2 2'],
  },
  {
    kind: 'queue',
    label: 'Queue',
    paths: ['M3 8h5v8H3z', 'M9.5 8h5v8h-5z', 'M16 8h5v8h-5z'],
  },
  {
    kind: 'cart',
    label: 'Shop',
    paths: [
      'M1 2h3l2.7 12.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L22 7H5.1',
      'M10 20.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z',
      'M20 20.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z',
    ],
  },
]

export const ICON_KINDS: readonly IconKind[] = ICON_DEFS.map((d) => d.kind)

export const DEFAULT_ICON_SIZE = 72

const icons = new Map<IconKind, Path2D>()

/** One combined path per icon (built lazily; Path2D needs a browser). */
export function iconPath(kind: IconKind): Path2D {
  let p = icons.get(kind)
  if (!p) {
    p = new Path2D()
    const def = ICON_DEFS.find((d) => d.kind === kind) ?? ICON_DEFS[0]
    for (const d of def.paths) p.addPath(new Path2D(d))
    icons.set(kind, p)
  }
  return p
}

/** Brush size (S/M/L) → icon line width on the 24-unit grid. */
export function iconGridStroke(size: number): number {
  return scaleBySize(size, [[4, 0.9], [8, 1.3], [16, 2]], 0.6)
}

/** The square (in the item's box, centered) the 24-grid icon is drawn in. */
export function iconSquare(item: Pick<IconItem, 'x' | 'y' | 'width' | 'height'>): { x: number; y: number; side: number } {
  const side = Math.min(item.width, item.height)
  return { x: item.x + (item.width - side) / 2, y: item.y + (item.height - side) / 2, side }
}

/** Draw an icon item (world units; caller sets the camera). */
export function drawIcon(ctx: CanvasRenderingContext2D, item: IconItem): void {
  const { x, y, side } = iconSquare(item)
  const k = side / 24
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  const path = iconPath(item.icon)
  if (item.fill) {
    ctx.fillStyle = item.fill
    ctx.fill(path)
  }
  ctx.strokeStyle = item.color
  ctx.lineWidth = iconGridStroke(item.size)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(path)
  ctx.restore()
}
