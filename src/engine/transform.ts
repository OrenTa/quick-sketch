import type { SceneItem, ShapeItem } from './types'

/** Axis-aligned affine transform (no rotation): x' = x * sx + tx, y' = y * sy + ty. */
export interface Affine {
  sx: number
  sy: number
  tx: number
  ty: number
}

export const IDENTITY: Affine = { sx: 1, sy: 1, tx: 0, ty: 0 }

export function translation(dx: number, dy: number): Affine {
  return { sx: 1, sy: 1, tx: dx, ty: dy }
}

/** Scale by (sx, sy) keeping the point (ax, ay) fixed. */
export function scaleAbout(ax: number, ay: number, sx: number, sy: number): Affine {
  return { sx, sy, tx: ax - ax * sx, ty: ay - ay * sy }
}

export function isIdentity(m: Affine): boolean {
  return m.sx === 1 && m.sy === 1 && m.tx === 0 && m.ty === 0
}

export function applyAffine(m: Affine, x: number, y: number): [number, number] {
  return [x * m.sx + m.tx, y * m.sy + m.ty]
}

/**
 * Return a transformed copy of an item. Geometry moves/scales; line widths stay the same
 * (like most drawing apps). Text scales its font size by the vertical factor.
 */
export function transformItem<T extends SceneItem>(item: T, m: Affine): T {
  switch (item.type) {
    case 'stroke':
      return { ...item, points: item.points.map(([x, y, t]) => [x * m.sx + m.tx, y * m.sy + m.ty, t]) }
    case 'shape': {
      const [x1, y1] = applyAffine(m, item.x1, item.y1)
      const [x2, y2] = applyAffine(m, item.x2, item.y2)
      // Mirroring (negative scale) mirrors the surface directions too.
      const flip = (n: [number, number] | undefined): [number, number] | undefined =>
        n && [n[0] * Math.sign(m.sx || 1), n[1] * Math.sign(m.sy || 1)]
      const out: ShapeItem = { ...item, x1, y1, x2, y2 }
      if (item.startNormal) out.startNormal = flip(item.startNormal)
      if (item.endNormal) out.endNormal = flip(item.endNormal)
      return out as T
    }
    case 'curve':
      return {
        ...item,
        cx: item.cx * m.sx + m.tx,
        cy: item.cy * m.sy + m.ty,
        rx: item.rx * Math.abs(m.sx),
        ry: item.ry * Math.abs(m.sy),
      }
    case 'connector': {
      const mapEnd = (end: typeof item.from) =>
        'nodeId' in end ? end : { x: end.x * m.sx + m.tx, y: end.y * m.sy + m.ty }
      return {
        ...item,
        from: mapEnd(item.from),
        to: mapEnd(item.to),
        points: item.points.map(([x, y]): [number, number] => [x * m.sx + m.tx, y * m.sy + m.ty]),
      }
    }
    case 'node':
    case 'icon':
    case 'image': {
      const [x1, y1] = applyAffine(m, item.x, item.y)
      const [x2, y2] = applyAffine(m, item.x + item.width, item.y + item.height)
      return { ...item, x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }
    }
    case 'text': {
      const k = Math.abs(m.sy)
      const [x, y] = applyAffine(m, item.x, item.y)
      return { ...item, x, y, fontSize: item.fontSize * k, width: item.width * k, height: item.height * k }
    }
  }
}
