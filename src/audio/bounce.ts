/**
 * Synthesized rubber-ball bounce (no audio files).
 *
 * A bounce is a short "tock": a low sine whose pitch drops quickly right after impact
 * (the ball's body), plus a very short band-passed noise click (the contact). Harder hits
 * are louder; smaller balls are a little higher. Sounds are rate-limited so a ball rolling
 * or rattling in a corner doesn't turn into a buzz.
 */

const MIN_GAP_S = 0.018 // between any two bounce sounds
const MAX_VOLUME = 0.55

export class BounceSound {
  enabled = true
  private ctx: AudioContext | null = null
  private noise: AudioBuffer | null = null
  private lastAt = 0

  constructor(private makeContext: () => AudioContext = () => new AudioContext()) {}

  /** `intensity` 0–1 (impact speed), `pitch` ~1 (smaller balls > 1). */
  bounce(intensity: number, pitch = 1): void {
    if (!this.enabled || intensity < 0.04) return
    const ctx = this.context()
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()
    const t = ctx.currentTime
    if (t - this.lastAt < MIN_GAP_S) return
    this.lastAt = t

    const level = MAX_VOLUME * Math.min(1, intensity) ** 1.3
    const out = ctx.createGain()
    out.gain.value = level
    out.connect(ctx.destination)

    // Body: sine dropping from ~1.8× to its base pitch in 30 ms, ringing out over ~160 ms.
    const base = (170 + Math.random() * 50) * pitch
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(base * 1.8, t)
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.03)
    const body = ctx.createGain()
    body.gain.setValueAtTime(0.0001, t)
    body.gain.exponentialRampToValueAtTime(1, t + 0.003)
    body.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
    osc.connect(body).connect(out)
    osc.start(t)
    osc.stop(t + 0.18)

    // Contact click: 25 ms of band-passed noise.
    const click = ctx.createBufferSource()
    click.buffer = this.noiseBuffer(ctx)
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = 1600 * pitch
    band.Q.value = 1.2
    const clickGain = ctx.createGain()
    clickGain.gain.setValueAtTime(0.6, t)
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.025)
    click.connect(band).connect(clickGain).connect(out)
    click.start(t, Math.random() * 0.2)
    click.stop(t + 0.03)

    osc.onended = () => out.disconnect()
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
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buf
    return buf
  }
}
