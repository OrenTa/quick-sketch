/**
 * Synthesized cannon sounds (no audio files).
 *
 * - fire(): a short muffled "thump" — low-passed noise plus a quick low sine drop.
 * - boom(): a small explosion — a noise burst whose low-pass filter closes over ~0.6 s
 *   (bright crack → dull rumble) on top of a deep sine thud.
 */

const MAX_VOLUME = 0.6

export class BoomSound {
  enabled = true
  private ctx: AudioContext | null = null
  private noise: AudioBuffer | null = null

  constructor(private makeContext: () => AudioContext = () => new AudioContext()) {}

  fire(): void {
    this.play(0.45, 0.16, 500, 260, 110, 45)
  }

  boom(): void {
    this.play(MAX_VOLUME, 0.7, 2600, 160, 85, 32)
  }

  /** Noise through a closing low-pass + a falling sine, both fading over `dur` seconds. */
  private play(level: number, dur: number, cutoffFrom: number, cutoffTo: number, thudFrom: number, thudTo: number): void {
    if (!this.enabled) return
    const ctx = this.context()
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime

    const out = ctx.createGain()
    out.gain.value = level
    out.connect(ctx.destination)

    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer(ctx)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(cutoffFrom, t)
    lp.frequency.exponentialRampToValueAtTime(cutoffTo, t + dur * 0.8)
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.0001, t)
    noiseGain.gain.exponentialRampToValueAtTime(1, t + 0.005)
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(lp).connect(noiseGain).connect(out)
    src.start(t, Math.random() * 0.2)
    src.stop(t + dur + 0.02)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(thudFrom, t)
    osc.frequency.exponentialRampToValueAtTime(thudTo, t + dur * 0.6)
    const thud = ctx.createGain()
    thud.gain.setValueAtTime(0.0001, t)
    thud.gain.exponentialRampToValueAtTime(0.9, t + 0.008)
    thud.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.8)
    osc.connect(thud).connect(out)
    osc.start(t)
    osc.stop(t + dur)

    src.onended = () => out.disconnect()
  }

  private context(): AudioContext | null {
    try {
      this.ctx ??= this.makeContext()
      return this.ctx
    } catch {
      this.enabled = false
      return null
    }
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.0), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buf
    return buf
  }
}
