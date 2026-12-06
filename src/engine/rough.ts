/**
 * Hand-drawn ("sketchy") line geometry, in the spirit of Excalidraw / rough.js (pure — no DOM).
 * Every line is drawn twice with slightly different wobble: ends jittered, segments bowed,
 * long smooth paths gently waving. Randomness is seeded from the item id, so an item keeps
 * the same wobble every time it is drawn (and while it moves or resizes).
 */

type Pt = [number, number]

/** A small fast seeded random generator (mulberry32). Returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** How far (world units) ends may wander for a line of this width. */
function maxOffset(lineWidth: number): number {
  return 1.6 + lineWidth * 0.3
}

/** Polylines with more points than this are smooth paths (curves, pills): they wave instead of bowing per segment. */
const SMOOTH_PATH_POINTS = 12

/** One hand-drawn pass of a straight segment: jittered ends, a slight bow in the middle. */
function roughSegment(a: Pt, b: Pt, off: number, rand: () => number): Pt[] {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len < 1e-6) return [a, b]
  const o = Math.min(off, len * 0.08)
  const j = () => (rand() * 2 - 1) * o
  const s: Pt = [a[0] + j(), a[1] + j()]
  const e: Pt = [b[0] + j(), b[1] + j()]
  // Bow: offset the middle sideways, more on long lines (capped).
  const bow = (rand() * 2 - 1) * Math.min(len * 0.018, off * 2.2)
  const nx = -dy / len
  const ny = dx / len
  const t = 0.4 + rand() * 0.2 // the bow's peak sits near, not exactly at, the middle
  const cx = s[0] + (e[0] - s[0]) * t + nx * bow * 2
  const cy = s[1] + (e[1] - s[1]) * t + ny * bow * 2
  const n = Math.max(4, Math.min(24, Math.round(len / 10)))
  const out: Pt[] = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const w0 = (1 - u) * (1 - u)
    const w1 = 2 * u * (1 - u)
    const w2 = u * u
    out.push([w0 * s[0] + w1 * cx + w2 * e[0], w0 * s[1] + w1 * cy + w2 * e[1]])
  }
  return out
}

/** One pass of a smooth (many-point) path: a slow sideways wave plus a small shift. */
function roughSmoothPass(pts: readonly Pt[], off: number, rand: () => number, closed: boolean): Pt[] {
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = cum[cum.length - 1] || 1
  // Closed paths need a whole number of waves so the ends meet.
  const waves = closed ? 1 + Math.floor(rand() * 3) : Math.max(0.5, total / (180 + rand() * 160))
  const phase = rand() * Math.PI * 2
  const amp = Math.min(off * 0.9, total * 0.01 + 0.5)
  const shiftX = (rand() * 2 - 1) * off * 0.4
  const shiftY = (rand() * 2 - 1) * off * 0.4
  return pts.map((p, i) => {
    const prev = pts[Math.max(0, i - 1)]
    const next = pts[Math.min(pts.length - 1, i + 1)]
    const tx = next[0] - prev[0]
    const ty = next[1] - prev[1]
    const tl = Math.hypot(tx, ty) || 1
    const d = amp * Math.sin((cum[i] / total) * waves * Math.PI * 2 + phase)
    return [p[0] - (ty / tl) * d + shiftX, p[1] + (tx / tl) * d + shiftY]
  })
}

/**
 * Hand-drawn version of a polyline: a list of polylines to stroke (two passes).
 * Short polylines (lines, elbows, rectangles, diamonds) get each segment drawn on its own,
 * so corners overlap a little like pen strokes; long smooth ones wave as a whole.
 */
export function roughPolyline(points: readonly Pt[], seed: number, lineWidth: number, closed = false): Pt[][] {
  if (points.length < 2) return [points.map((p): Pt => [p[0], p[1]])]
  const rand = seededRandom(seed)
  const off = maxOffset(lineWidth)
  const out: Pt[][] = []
  if (points.length > SMOOTH_PATH_POINTS) {
    const pts = closed ? [...points, points[0]] : points
    for (let pass = 0; pass < 2; pass++) out.push(roughSmoothPass(pts, off * (pass ? 1.3 : 1), rand, closed))
    return out
  }
  const pts = closed ? [...points, points[0]] : points
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < pts.length; i++) {
      let a = pts[i - 1]
      let b = pts[i]
      if (closed) {
        // Closed outlines: let segments run slightly past the corners, like a quick pen.
        const dx = b[0] - a[0]
        const dy = b[1] - a[1]
        const len = Math.hypot(dx, dy) || 1
        const over = Math.min(len * 0.04, off * 1.2) * rand()
        a = [a[0] - (dx / len) * over, a[1] - (dy / len) * over]
        b = [b[0] + (dx / len) * over, b[1] + (dy / len) * over]
      }
      out.push(roughSegment(a, b, off * (pass ? 1.3 : 1), rand))
    }
  }
  return out
}

/**
 * Hand-drawn ellipse: two loops, each a little off in size and starting at a random angle,
 * running a bit past the start so the ends overlap instead of closing perfectly.
 */
export function roughEllipse(cx: number, cy: number, rx: number, ry: number, seed: number, lineWidth: number): Pt[][] {
  const rand = seededRandom(seed)
  const off = maxOffset(lineWidth)
  const perim = Math.PI * (rx + ry)
  const n = Math.max(20, Math.min(96, Math.round(perim / 8)))
  const out: Pt[][] = []
  for (let pass = 0; pass < 2; pass++) {
    const o = Math.min(off * (pass ? 1.3 : 1), Math.min(rx, ry) * 0.15 + 0.5)
    const rx2 = rx + (rand() * 2 - 1) * o * 0.6
    const ry2 = ry + (rand() * 2 - 1) * o * 0.6
    const start = rand() * Math.PI * 2
    const sweep = Math.PI * 2 + 0.15 + rand() * 0.35
    const wPhase = rand() * Math.PI * 2
    const loop: Pt[] = []
    const steps = Math.round((n * sweep) / (Math.PI * 2))
    for (let i = 0; i <= steps; i++) {
      const a = start + (sweep * i) / steps
      const wobble = 1 + (Math.sin(a * 2 + wPhase) * o * 0.5) / Math.max(1, Math.min(rx, ry))
      loop.push([cx + Math.cos(a) * rx2 * wobble, cy + Math.sin(a) * ry2 * wobble])
    }
    out.push(loop)
  }
  return out
}
