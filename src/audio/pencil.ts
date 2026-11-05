/**
 * Synthesized pencil-on-paper sound (no audio files).
 *
 * A pencil scratch is mostly filtered noise:
 *  - "body": white noise through a band-pass around 2.5–5 kHz, louder and brighter as the pen moves faster;
 *  - "grain": high-passed noise in short random bursts, the crackle of graphite catching on paper fibres.
 * Small random jitter on every update keeps it from sounding like a loop.
 *
 * All methods take an optional time so the same code can render offline (tests, previews).
 */

export interface RevealSound {
  start(): void
  /** Pen speed relative to its average: 0 = still, 1 = fastest. */
  move(intensity: number): void
  stop(): void
}

interface Voice {
  source: AudioBufferSourceNode
  bandpass: BiquadFilterNode
  body: GainNode
  grain: GainNode
  master: GainNode
}

const NOISE_SECONDS = 2
const MASTER_VOLUME = 0.9

export class PencilSound implements RevealSound {
  enabled = true
  private ctx: BaseAudioContext | null = null
  private noise: AudioBuffer | null = null
  private voice: Voice | null = null

  constructor(private makeContext: () => BaseAudioContext = () => new AudioContext()) {}

  start(at?: number): void {
    if (!this.enabled || this.voice) return
    const ctx = this.context()
    if (!ctx) return
    if (ctx instanceof AudioContext && ctx.state === 'suspended') void ctx.resume()
    const t = at ?? ctx.currentTime

    const source = ctx.createBufferSource()
    source.buffer = this.noiseBuffer(ctx)
    source.loop = true

    const bandpass = ctx.createBiquadFilter()
    bandpass.type = 'bandpass'
    bandpass.frequency.value = 3000
    bandpass.Q.value = 0.8
    const body = ctx.createGain()
    body.gain.value = 0

    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 5500
    const grain = ctx.createGain()
    grain.gain.value = 0

    const master = ctx.createGain()
    master.gain.setValueAtTime(0, t)
    master.gain.linearRampToValueAtTime(MASTER_VOLUME, t + 0.04) // quick fade-in: no click

    source.connect(bandpass).connect(body).connect(master)
    source.connect(highpass).connect(grain).connect(master)
    master.connect(ctx.destination)
    // Start at a random point in the noise so consecutive drawings never sound identical.
    source.start(t, Math.random() * NOISE_SECONDS)

    this.voice = { source, bandpass, body, grain, master }
  }

  move(intensity: number, at?: number): void {
    const v = this.voice
    if (!v || !this.ctx) return
    const t = at ?? this.ctx.currentTime
    const s = Math.min(1, Math.max(0, intensity))
    const jitter = 0.8 + Math.random() * 0.4
    v.body.gain.setTargetAtTime((0.02 + 0.16 * s) * jitter, t, 0.02)
    v.bandpass.frequency.setTargetAtTime(2500 + 2500 * s, t, 0.05)
    // Occasional crackle bursts, more often and stronger when moving fast.
    const burst = Math.random() < 0.25 + 0.3 * s ? (0.015 + 0.06 * s) * Math.random() : 0.001
    v.grain.gain.setTargetAtTime(burst, t, 0.006)
  }

  stop(at?: number): void {
    const v = this.voice
    if (!v || !this.ctx) return
    this.voice = null
    const t = at ?? this.ctx.currentTime
    v.master.gain.cancelScheduledValues(t)
    v.master.gain.setTargetAtTime(0, t, 0.04) // short fade-out as the pencil lifts
    v.source.stop(t + 0.3)
    v.source.onended = () => v.master.disconnect()
  }

  private context(): BaseAudioContext | null {
    try {
      this.ctx ??= this.makeContext()
      return this.ctx
    } catch {
      this.enabled = false // no Web Audio support: stay silent
      return null
    }
  }

  private noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
    if (this.noise?.sampleRate === ctx.sampleRate) return this.noise
    const buf = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buf
    return buf
  }
}
