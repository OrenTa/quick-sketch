import type { CurveFamily, Rect } from './types'

/**
 * Parametric "math art" curves built from sin/cos.
 *
 * Each family generates points in its own natural coordinates; `curveGeometry` then
 * centers and scales them so the longer side spans [-1, 1]. A CurveItem places that
 * unit drawing in the world with a center (cx, cy) and half-extents (rx, ry).
 * Points equal to BREAK lift the pen (used for nested hearts).
 */

export type Pt = [number, number]
export type CurveParams = Record<string, number>

export interface ParamSpec {
  key: string
  label: string
  min: number
  max: number
  step: number
}

export interface Preset {
  name: string
  params: CurveParams
}

export interface CurveDef {
  family: CurveFamily
  label: string
  /** One-line description for tooltips. */
  blurb: string
  params: ParamSpec[]
  presets: Preset[]
  /** Line width multiplier; dense families look better with finer lines. */
  lineScale?: number
  generate(p: CurveParams): Pt[]
  random(): CurveParams
}

export const BREAK: Pt = [NaN, NaN]
const TAU = Math.PI * 2
const MAX_POINTS = 12000
const HARMONOGRAPH_MAX_POINTS = 30000

function gcd(a: number, b: number): number {
  a = Math.abs(Math.round(a))
  b = Math.abs(Math.round(b))
  while (b) [a, b] = [b, a % b]
  return a || 1
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const randInt = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1))
const rand = (lo: number, hi: number, step: number) => {
  const v = lo + Math.random() * (hi - lo)
  return Number((Math.round(v / step) * step).toFixed(4))
}

/** Sample f(t) for t in [0, end] with `steps` segments (capped at `max`). */
function sample(end: number, steps: number, f: (t: number) => Pt, max = MAX_POINTS): Pt[] {
  const n = clamp(Math.ceil(steps), 64, max)
  const out: Pt[] = new Array(n + 1)
  for (let i = 0; i <= n; i++) out[i] = f((i / n) * end)
  return out
}

const rose: CurveDef = {
  family: 'rose',
  label: 'Rose',
  blurb: 'Petal flowers: r = cos(n/d · θ)',
  params: [
    { key: 'n', label: 'Petals (n)', min: 1, max: 12, step: 1 },
    { key: 'd', label: 'Lace (d)', min: 1, max: 9, step: 1 },
  ],
  presets: [
    { name: 'Five petals', params: { n: 5, d: 1 } },
    { name: 'Eight petals', params: { n: 4, d: 1 } },
    { name: 'Lace', params: { n: 7, d: 3 } },
    { name: 'Bloom', params: { n: 6, d: 5 } },
    { name: 'Star lace', params: { n: 5, d: 4 } },
  ],
  generate(p) {
    let n = Math.round(p.n)
    let d = Math.round(p.d)
    const g = gcd(n, d)
    n /= g
    d /= g
    const k = n / d
    // The curve closes after π·d when n and d are both odd, otherwise after 2π·d.
    const period = (n * d) % 2 === 1 ? Math.PI * d : TAU * d
    return sample(period, period * Math.max(n, 1) * 40, (t) => {
      const r = Math.cos(k * t)
      return [r * Math.cos(t), r * Math.sin(t)]
    })
  },
  random() {
    let n: number, d: number
    do {
      n = randInt(2, 9)
      d = randInt(1, 7)
    } while (gcd(n, d) !== 1)
    return { n, d }
  },
}

const spiro: CurveDef = {
  family: 'spiro',
  label: 'Spirograph',
  blurb: 'A wheel rolling inside a ring (hypotrochoid)',
  params: [
    { key: 'R', label: 'Ring teeth', min: 3, max: 24, step: 1 },
    { key: 'r', label: 'Wheel teeth', min: 1, max: 23, step: 1 },
    { key: 'pen', label: 'Pen offset', min: 0.1, max: 1.6, step: 0.01 },
  ],
  presets: [
    { name: 'Classic', params: { R: 8, r: 5, pen: 0.9 } },
    { name: 'Lace ring', params: { R: 12, r: 7, pen: 0.65 } },
    { name: 'Loops', params: { R: 10, r: 3, pen: 1.35 } },
    { name: 'Dense', params: { R: 17, r: 11, pen: 0.8 } },
  ],
  generate(p) {
    const R = Math.round(p.R)
    const r = clamp(Math.round(p.r), 1, R - 1)
    const d = p.pen * r
    const turns = r / gcd(R, r) // revolutions until the pattern repeats
    const k = (R - r) / r
    return sample(TAU * turns, turns * 360, (t) => [
      (R - r) * Math.cos(t) + d * Math.cos(k * t),
      (R - r) * Math.sin(t) - d * Math.sin(k * t),
    ])
  },
  random() {
    let R: number, r: number
    do {
      R = randInt(5, 18)
      r = randInt(2, R - 1)
    } while (r / gcd(R, r) > 12)
    return { R, r, pen: rand(0.4, 1.4, 0.01) }
  },
}

const lissajous: CurveDef = {
  family: 'lissajous',
  label: 'Lissajous',
  blurb: 'Ribbons and knots: x = sin(a·t + φ), y = sin(b·t)',
  params: [
    { key: 'a', label: 'X waves (a)', min: 1, max: 9, step: 1 },
    { key: 'b', label: 'Y waves (b)', min: 1, max: 9, step: 1 },
    { key: 'phase', label: 'Twist (φ)', min: 0, max: 3.14, step: 0.01 },
  ],
  presets: [
    { name: 'Pretzel', params: { a: 3, b: 2, phase: 1.57 } },
    { name: 'Ribbon', params: { a: 5, b: 4, phase: 1.57 } },
    { name: 'Knot', params: { a: 3, b: 4, phase: 0.79 } },
    { name: 'Figure eight', params: { a: 1, b: 2, phase: 1.57 } },
  ],
  generate(p) {
    const a = Math.round(p.a)
    const b = Math.round(p.b)
    return sample(TAU, 400 * Math.max(a, b), (t) => [Math.sin(a * t + p.phase), Math.sin(b * t)])
  },
  random() {
    let a: number, b: number
    do {
      a = randInt(1, 7)
      b = randInt(1, 7)
    } while (a === b || gcd(a, b) !== 1)
    return { a, b, phase: rand(0.2, 3.1, 0.01) }
  },
}

const butterfly: CurveDef = {
  family: 'butterfly',
  label: 'Butterfly',
  blurb: "Temple Fay's butterfly: r = e^sinθ − 2cos4θ + sin⁵((2θ−π)/24)",
  params: [
    { key: 'wings', label: 'Wing depth', min: 0, max: 4, step: 0.1 },
    { key: 'cycles', label: 'Layers', min: 1, max: 12, step: 1 },
    { key: 'tail', label: 'Flutter', min: 0, max: 1.5, step: 0.05 },
  ],
  presets: [
    { name: 'Monarch', params: { wings: 2, cycles: 12, tail: 1 } },
    { name: 'Moth', params: { wings: 1.2, cycles: 12, tail: 1 } },
    { name: 'Simple', params: { wings: 2, cycles: 1, tail: 0 } },
  ],
  generate(p) {
    const cycles = Math.round(p.cycles)
    return sample(TAU * cycles, cycles * 700, (t) => {
      const r = Math.exp(Math.sin(t)) - p.wings * Math.cos(4 * t) + p.tail * Math.sin((2 * t - Math.PI) / 24) ** 5
      return [Math.sin(t) * r, -Math.cos(t) * r] // y flipped so it stands upright on screen
    })
  },
  random() {
    return { wings: rand(1, 3, 0.1), cycles: randInt(3, 12), tail: rand(0, 1.2, 0.05) }
  },
}

const harmonograph: CurveDef = {
  family: 'harmonograph',
  label: 'Harmonograph',
  blurb: 'Swinging pendulums drawing inward spirals',
  params: [
    { key: 'a', label: 'X swing', min: 1, max: 6, step: 1 },
    { key: 'b', label: 'Y swing', min: 1, max: 6, step: 1 },
    { key: 'detune', label: 'Drift', min: 0, max: 0.04, step: 0.001 },
    { key: 'phase', label: 'Phase', min: 0, max: 3.14, step: 0.01 },
    { key: 'damping', label: 'Fade', min: 0.008, max: 0.05, step: 0.001 },
  ],
  presets: [
    { name: 'Pendulum', params: { a: 2, b: 3, detune: 0.01, phase: 1.2, damping: 0.012 } },
    { name: 'Vortex', params: { a: 3, b: 3, detune: 0.02, phase: 1.57, damping: 0.01 } },
    { name: 'Ribbon', params: { a: 1, b: 2, detune: 0.008, phase: 0.8, damping: 0.015 } },
  ],
  generate(p) {
    const a = Math.round(p.a)
    const b = Math.round(p.b)
    const end = 5 / p.damping // until amplitude has decayed to e^-5
    // ~60 samples per swing so the big outer loops stay smooth; this family needs extra points.
    const steps = (end * Math.max(a, b) * 60) / TAU
    return sample(
      end,
      steps,
      (t) => {
        const decay = Math.exp(-p.damping * t)
        return [Math.sin(a * t + p.phase) * decay, Math.sin((b + p.detune) * t) * decay]
      },
      HARMONOGRAPH_MAX_POINTS,
    )
  },
  random() {
    return {
      a: randInt(1, 4),
      b: randInt(1, 4),
      detune: rand(0.004, 0.03, 0.001),
      phase: rand(0, 3.1, 0.01),
      damping: rand(0.008, 0.02, 0.001),
    }
  },
}

const heart: CurveDef = {
  family: 'heart',
  label: 'Heart',
  blurb: 'x = 16sin³t, y = 13cos t − 5cos2t − 2cos3t − cos4t',
  params: [
    { key: 'layers', label: 'Layers', min: 1, max: 8, step: 1 },
    { key: 'spacing', label: 'Spacing', min: 0.3, max: 0.95, step: 0.01 },
  ],
  presets: [
    { name: 'Heart', params: { layers: 1, spacing: 0.8 } },
    { name: 'Nested', params: { layers: 5, spacing: 0.82 } },
  ],
  generate(p) {
    const out: Pt[] = []
    const layers = Math.round(p.layers)
    for (let l = 0; l < layers; l++) {
      const s = p.spacing ** l
      if (l > 0) out.push(BREAK)
      out.push(
        ...sample(TAU, 360, (t) => [
          16 * Math.sin(t) ** 3 * s,
          -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s,
        ]),
      )
    }
    return out
  },
  random() {
    return { layers: randInt(1, 6), spacing: rand(0.7, 0.9, 0.01) }
  },
}

const maurer: CurveDef = {
  family: 'maurer',
  label: 'Maurer rose',
  blurb: 'Straight lines hopping around a rose every d degrees',
  lineScale: 0.4,
  params: [
    { key: 'n', label: 'Petals (n)', min: 2, max: 12, step: 1 },
    { key: 'd', label: 'Hop (d°)', min: 1, max: 179, step: 1 },
  ],
  presets: [
    { name: 'Classic', params: { n: 6, d: 71 } },
    { name: 'Star web', params: { n: 2, d: 39 } },
    { name: 'Crystal', params: { n: 7, d: 19 } },
  ],
  generate(p) {
    const n = Math.round(p.n)
    const d = Math.round(p.d)
    const out: Pt[] = []
    for (let k = 0; k <= 360; k++) {
      const theta = ((k * d) % 360) * (Math.PI / 180)
      const r = Math.sin(n * theta)
      out.push([r * Math.cos(theta), r * Math.sin(theta)])
    }
    return out
  },
  random() {
    return { n: randInt(2, 9), d: randInt(11, 179) }
  },
}

export const CURVES: Record<CurveFamily, CurveDef> = { rose, spiro, lissajous, butterfly, harmonograph, heart, maurer }
export const CURVE_FAMILIES = Object.keys(CURVES) as CurveFamily[]

export interface CurveGeometry {
  /** Normalized points (longer side spans [-1, 1]); BREAK entries lift the pen. */
  points: Pt[]
  /** Bounds of the normalized points. */
  bounds: Rect
}

const cache = new Map<string, CurveGeometry>()
const CACHE_LIMIT = 64

/** Normalized geometry for a family + params (memoized: slider drags reuse recent results). */
export function curveGeometry(family: CurveFamily, params: CurveParams): CurveGeometry {
  const key = family + JSON.stringify(Object.entries(params).sort())
  const hit = cache.get(key)
  if (hit) return hit

  const raw = CURVES[family].generate(params)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of raw) {
    if (Number.isNaN(x)) continue
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const half = Math.max(maxX - minX, maxY - minY) / 2 || 1
  const points = raw.map(([x, y]): Pt => (Number.isNaN(x) ? BREAK : [(x - cx) / half, (y - cy) / half]))
  const geom: CurveGeometry = {
    points,
    bounds: { minX: (minX - cx) / half, minY: (minY - cy) / half, maxX: (maxX - cx) / half, maxY: (maxY - cy) / half },
  }

  cache.set(key, geom)
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!)
  return geom
}

/** Rendered line width for a curve: thinner than pen strokes, since curves overlap a lot. */
export function curveLineWidth(item: { size: number; family: CurveFamily }): number {
  return Math.max(0.5, item.size * 0.5 * (CURVES[item.family].lineScale ?? 1))
}

/** Color along a rainbow curve; f in [0, 1]. Stops short of wrapping back to red. */
export function rainbowColor(f: number): string {
  return `hsl(${Math.round(f * 300)}, 80%, 50%)`
}
