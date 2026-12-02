import type { Instrument } from '../engine/toys/music'

/**
 * Synthesized notes for musical lines (no audio files). Four small instruments, each a few
 * sine/triangle partials with a fast attack and an exponential ring-out:
 * marimba (wooden, short), bell (inharmonic, long), pluck (filtered string), glass (pure, airy).
 * Rate-limited and capped in polyphony so a pile of marbles stays musical instead of noisy.
 */

const MIN_GAP_S = 0.022
const MAX_VOICES = 14
const MASTER = 0.32

interface Partial {
  ratio: number
  gain: number
  decay: number
  type?: OscillatorType
}

const VOICES: Record<Exclude<Instrument, 'pluck'>, Partial[]> = {
  marimba: [
    { ratio: 1, gain: 1, decay: 0.55 },
    { ratio: 4, gain: 0.22, decay: 0.09 },
    { ratio: 9.9, gain: 0.05, decay: 0.03 },
  ],
  bell: [
    { ratio: 1, gain: 0.8, decay: 1.6 },
    { ratio: 2.76, gain: 0.45, decay: 0.9 },
    { ratio: 5.4, gain: 0.22, decay: 0.45 },
    { ratio: 8.93, gain: 0.1, decay: 0.25 },
  ],
  glass: [
    { ratio: 1, gain: 0.8, decay: 1.3 },
    { ratio: 2, gain: 0.3, decay: 0.8 },
    { ratio: 3.01, gain: 0.12, decay: 0.5 },
  ],
}

export class NoteSound {
  enabled = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private lastAt = 0
  private voices = 0

  constructor(private makeContext: () => AudioContext = () => new AudioContext()) {}

  /** Play `freq` Hz on `instrument`; `intensity` 0–1 is how hard the ball hit. */
  play(freq: number, intensity: number, instrument: Instrument): void {
    if (!this.enabled || intensity < 0.03 || this.voices >= MAX_VOICES) return
    const ctx = this.context()
    if (!ctx || !this.master) return
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime
    if (t - this.lastAt < MIN_GAP_S) return
    this.lastAt = t

    const level = 0.25 + 0.75 * Math.min(1, intensity) ** 0.8
    const out = ctx.createGain()
    out.gain.value = level
    out.connect(this.master)
    this.voices++
    let longest = 0
    const ended = () => {
      this.voices--
      out.disconnect()
    }

    if (instrument === 'pluck') {
      // A string: triangle + a little saw through a closing low-pass.
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(freq * 8, t)
      lp.frequency.exponentialRampToValueAtTime(freq * 1.5, t + 0.3)
      lp.Q.value = 2
      const env = ctx.createGain()
      env.gain.setValueAtTime(0.0001, t)
      env.gain.exponentialRampToValueAtTime(0.9, t + 0.003)
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.8)
      lp.connect(env).connect(out)
      const oscs = (['triangle', 'sawtooth'] as OscillatorType[]).map((type, i) => {
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.value = freq
        const g = ctx.createGain()
        g.gain.value = i === 0 ? 1 : 0.25
        o.connect(g).connect(lp)
        o.start(t)
        o.stop(t + 0.85)
        return o
      })
      oscs[0].onended = ended
      return
    }

    let last: OscillatorNode | null = null
    for (const p of VOICES[instrument]) {
      const f = freq * p.ratio
      if (f > 16000) continue
      const o = ctx.createOscillator()
      o.type = p.type ?? 'sine'
      o.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(p.gain, t + (instrument === 'glass' ? 0.006 : 0.002))
      g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + p.decay + 0.02)
      if (p.decay >= longest) {
        longest = p.decay
        last = o
      }
    }
    if (last) last.onended = ended
    else ended()
  }

  private context(): AudioContext | null {
    try {
      if (!this.ctx) {
        this.ctx = this.makeContext()
        // A gentle compressor keeps chords of many marbles from clipping.
        const comp = this.ctx.createDynamicsCompressor()
        comp.threshold.value = -18
        comp.ratio.value = 4
        this.master = this.ctx.createGain()
        this.master.gain.value = MASTER
        this.master.connect(comp).connect(this.ctx.destination)
      }
      return this.ctx
    } catch {
      this.enabled = false
      return null
    }
  }
}
