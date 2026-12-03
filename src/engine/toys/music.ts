import { shapeLinePoints } from '../lineRoute'
import type { SceneItem } from '../types'

/**
 * Musical lines: when a ball hits something drawn, it plays a note.
 * Longer things play lower notes (like real strings and xylophone bars), and every note is
 * on a pentatonic scale, so any combination sounds pleasant. The color picks the instrument.
 */

export type Instrument = 'marimba' | 'bell' | 'pluck' | 'glass'

/** C major pentatonic (C D E G A) from C3 up to C6: 16 notes, low → high. */
export const SCALE: readonly number[] = (() => {
  const steps = [0, 2, 4, 7, 9]
  const out: number[] = []
  for (let octave = 0; octave < 3; octave++) for (const s of steps) out.push(130.81 * 2 ** ((octave * 12 + s) / 12))
  out.push(130.81 * 8)
  return out
})()

/** Shortest / longest lengths (world units) that still change the note. */
const SHORT = 40
const LONG = 1200

/** How "long" an item is, for its pitch: path length for lines, size for boxes and shapes. */
export function itemLength(item: SceneItem): number {
  switch (item.type) {
    case 'stroke':
      return polylineLength(item.points)
    case 'connector':
      return polylineLength(item.points)
    case 'shape': {
      const w = Math.abs(item.x2 - item.x1)
      const h = Math.abs(item.y2 - item.y1)
      return item.shape === 'line' || item.shape === 'arrow' ? polylineLength(shapeLinePoints(item)) : w + h
    }
    case 'curve':
      return 2 * (item.rx + item.ry)
    default:
      return item.width + item.height
  }
}

function polylineLength(pts: readonly (readonly number[])[]): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return len
}

/** Index into SCALE for a length: short → high, long → low (logarithmic, like pitch). */
export function noteIndex(length: number): number {
  const t = Math.log(Math.max(SHORT, length) / SHORT) / Math.log(LONG / SHORT)
  return Math.round((1 - Math.min(1, t)) * (SCALE.length - 1))
}

export function noteFrequency(length: number): number {
  return SCALE[noteIndex(length)]
}

/** Instrument for a line color: grays → marimba, warm → bell, greens/yellows → pluck, blues/violets → glass. */
export function instrumentFor(color: string): Instrument {
  const hsl = hexToHueSat(color)
  if (!hsl || hsl.sat < 0.18) return 'marimba'
  const h = hsl.hue
  if (h < 45 || h >= 300) return 'bell'
  if (h < 170) return 'pluck'
  return 'glass'
}

function hexToHueSat(color: string): { hue: number; sat: number } | null {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255
  const g = ((n >> 8) & 255) / 255
  const b = (n & 255) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let hue = 0
  if (d > 0) {
    if (max === r) hue = 60 * (((g - b) / d) % 6)
    else if (max === g) hue = 60 * ((b - r) / d + 2)
    else hue = 60 * ((r - g) / d + 4)
  }
  return { hue: (hue + 360) % 360, sat }
}
