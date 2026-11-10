/**
 * Shape auto-correct for the Shape pen: turns a wobbly hand-drawn stroke into a clean
 * line, arrow, rectangle, ellipse or polygon (triangle, diamond, …). Pure geometry, no state.
 * Returns null when the stroke doesn't look like any of them, so it stays freehand.
 */

type Pt = [number, number]

export type Recognized =
  | { kind: 'line'; a: Pt; b: Pt }
  /** `a` = tail, `b` = tip. `double` = a head at both ends. */
  | { kind: 'arrow'; a: Pt; b: Pt; double: boolean }
  | { kind: 'rect'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'ellipse'; x1: number; y1: number; x2: number; y2: number }
  /** Closed polygon corners (not repeated at the end). */
  | { kind: 'polygon'; points: Pt[] }

/** Mean fit error allowed, as a fraction of the stroke's bounding-box diagonal. */
const CLOSED_FIT = 0.045
/** Ends closer than this (fraction of the diagonal) count as a closed shape. */
const CLOSE_GAP = 0.22
/** Corner-finding tolerance (fraction of the diagonal). */
const CORNER_TOL = 0.07
/** Polygon edges within this many degrees of horizontal/vertical count as axis-aligned. */
const AXIS_DEG = 14

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

function pathLength(pts: Pt[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i])
  return len
}

/** Ramer–Douglas–Peucker: indices of the points kept. */
function rdp(pts: Pt[], tol: number, lo = 0, hi = pts.length - 1, out: number[] = [lo]): number[] {
  let maxD = -1
  let idx = -1
  for (let i = lo + 1; i < hi; i++) {
    const d = segDist(pts[i], pts[lo], pts[hi])
    if (d > maxD) {
      maxD = d
      idx = i
    }
  }
  if (idx >= 0 && maxD > tol) {
    rdp(pts, tol, lo, idx, out)
    rdp(pts, tol, idx, hi, out)
  } else {
    out.push(hi)
  }
  return out
}

/** Interior turn at b in degrees (0 = straight on, 180 = doubling back). */
function turnDeg(a: Pt, b: Pt, c: Pt): number {
  const a1 = Math.atan2(b[1] - a[1], b[0] - a[0])
  const a2 = Math.atan2(c[1] - b[1], c[0] - b[0])
  let d = Math.abs(a2 - a1) * (180 / Math.PI)
  if (d > 180) d = 360 - d
  return d
}

/** Corners of a closed stroke: RDP on both halves (split at the point farthest from the start), then drop flat corners. */
function closedCorners(pts: Pt[], tol: number): Pt[] {
  let far = 0
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], pts[0]) > dist(pts[far], pts[0])) far = i
  const ring = [...pts, pts[0]]
  const idx = rdp(ring, tol, 0, far, [0])
  rdp(ring, tol, far, ring.length - 1, idx)
  let corners = idx.slice(0, -1).map((i) => ring[i])
  // Remove near-straight vertices (including the start point, which needn't be a corner).
  let changed = true
  while (changed && corners.length > 3) {
    changed = false
    for (let i = 0; i < corners.length; i++) {
      const n = corners.length
      const prev = corners[(i - 1 + n) % n]
      const next = corners[(i + 1) % n]
      if (turnDeg(prev, corners[i], next) < 25 || dist(prev, corners[i]) < tol * 0.8) {
        corners = corners.filter((_, j) => j !== i)
        changed = true
        break
      }
    }
  }
  return corners
}

function meanPolygonError(pts: Pt[], poly: Pt[]): number {
  let sum = 0
  for (const p of pts) {
    let best = Infinity
    for (let i = 0; i < poly.length; i++) best = Math.min(best, segDist(p, poly[i], poly[(i + 1) % poly.length]))
    sum += best
  }
  return sum / pts.length
}

/** Mean distance from the axis-aligned ellipse inscribed in the bounding box. */
function meanEllipseError(pts: Pt[], cx: number, cy: number, rx: number, ry: number): number {
  let sum = 0
  for (const [x, y] of pts) {
    const dx = x - cx
    const dy = y - cy
    const r = Math.hypot(dx, dy)
    const rho = Math.hypot(dx / rx, dy / ry)
    sum += rho === 0 ? Math.min(rx, ry) : r * Math.abs(1 - 1 / rho)
  }
  return sum / pts.length
}

function isAxisAligned(poly: Pt[]): boolean {
  return poly.every((p, i) => {
    const q = poly[(i + 1) % poly.length]
    const deg = Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) * (180 / Math.PI)) % 90
    return deg < AXIS_DEG || deg > 90 - AXIS_DEG
  })
}

function recognizeOpen(pts: Pt[], diag: number): Recognized | null {
  const a = pts[0]
  const b = pts[pts.length - 1]
  const chord = dist(a, b)
  // Straight line: barely longer than its chord and never far from it.
  if (chord > diag * 0.5 && pathLength(pts) < chord * 1.08 && pts.every((p) => segDist(p, a, b) < chord * 0.05)) {
    return { kind: 'line', a, b }
  }
  return recognizeArrow(pts, diag)
}

/** One-stroke arrow: a long straight shaft with a short head scribbled at one (or both) ends. */
function recognizeArrow(pts: Pt[], diag: number): Recognized | null {
  const idx = rdp(pts, diag * 0.05)
  if (idx.length < 4) return null
  let shaft = 0
  for (let i = 1; i < idx.length - 1; i++) {
    if (dist(pts[idx[i]], pts[idx[i + 1]]) > dist(pts[idx[shaft]], pts[idx[shaft + 1]])) shaft = i
  }
  const s0 = idx[shaft]
  const s1 = idx[shaft + 1]
  const tail = pts[s0]
  const tip = pts[s1]
  const len = dist(tail, tip)
  if (len < diag * 0.6) return null
  // The shaft itself must be straight.
  for (let i = s0; i <= s1; i++) if (segDist(pts[i], tail, tip) > len * 0.06) return null

  /** A head: short, near its end, and sticking out sideways from the shaft line. */
  const head = (part: Pt[], at: Pt): 'none' | 'head' | 'bad' => {
    if (pathLength(part) < len * 0.08) return 'none'
    let side = 0
    for (const p of part) {
      if (dist(p, at) > len * 0.4) return 'bad'
      const cross = ((tip[0] - tail[0]) * (p[1] - tail[1]) - (tip[1] - tail[1]) * (p[0] - tail[0])) / len
      side = Math.max(side, Math.abs(cross))
    }
    return side > len * 0.06 ? 'head' : 'bad'
  }
  const before = head(pts.slice(0, s0 + 1), tail)
  const after = head(pts.slice(s1), tip)
  if (before === 'bad' || after === 'bad') return null
  if (after === 'head') return { kind: 'arrow', a: tail, b: tip, double: before === 'head' }
  if (before === 'head') return { kind: 'arrow', a: tip, b: tail, double: false }
  return null
}

function recognizeClosed(pts: Pt[], diag: number, box: { minX: number; minY: number; maxX: number; maxY: number }): Recognized | null {
  const { minX, minY, maxX, maxY } = box
  const w = maxX - minX
  const h = maxY - minY
  if (Math.min(w, h) < diag * 0.08) return null // a flat loop: not a shape

  const ellipseErr = meanEllipseError(pts, (minX + maxX) / 2, (minY + maxY) / 2, w / 2, h / 2)
  const corners = closedCorners(pts, diag * CORNER_TOL)
  const polyErr = corners.length >= 3 && corners.length <= 6 ? meanPolygonError(pts, corners) : Infinity

  if (polyErr < ellipseErr && polyErr < diag * CLOSED_FIT) {
    if (corners.length === 4 && isAxisAligned(corners)) return { kind: 'rect', x1: minX, y1: minY, x2: maxX, y2: maxY }
    return { kind: 'polygon', points: corners }
  }
  if (ellipseErr < diag * CLOSED_FIT) return { kind: 'ellipse', x1: minX, y1: minY, x2: maxX, y2: maxY }
  return null
}

export function recognizeShape(input: readonly (readonly number[])[]): Recognized | null {
  const pts: Pt[] = input.map((p) => [p[0], p[1]])
  if (pts.length < 3) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const diag = Math.hypot(maxX - minX, maxY - minY)
  if (diag === 0) return null

  const gap = dist(pts[0], pts[pts.length - 1])
  // Closed: the ends meet and the stroke actually went around (not a line drawn back on itself).
  if (gap < diag * CLOSE_GAP && pathLength(pts) > diag * 1.8) {
    return recognizeClosed(pts, diag, { minX, minY, maxX, maxY })
  }
  return recognizeOpen(pts, diag)
}

/** Corner points → evenly spaced stroke samples (so the pen renders an even width), closed back to the start. */
export function polygonSamples(corners: Pt[], spacing: number): [number, number, number][] {
  const out: [number, number, number][] = []
  let t = 0
  const ring = [...corners, corners[0]]
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[i + 1]
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / spacing))
    for (let s = 0; s < steps; s++) {
      out.push([ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps, t])
      t += 8
    }
  }
  out.push([ring[0][0], ring[0][1], t])
  return out
}
