/**
 * A synthesized piano, good enough to fool a pitch detector: decaying
 * overtones that are slightly sharp of the harmonic series, a noisy hammer
 * strike, and a damper when the key comes up.
 */
import { random } from "#domain/Generator"

export interface Stroke {
  readonly midi: number
  /** Seconds. */
  readonly start: number
  readonly duration: number
  /** 0 to 1. */
  readonly velocity?: number
}

export interface RenderOptions {
  readonly sampleRate: number
  readonly seconds: number
  /** Level of steady background noise, 0 to 1. */
  readonly noise?: number
  /** Times of metronome clicks to mix in. */
  readonly clicks?: ReadonlyArray<number>
  /** Scales the fundamental, as a small microphone does to low notes. */
  readonly fundamental?: number
  readonly seed?: number
}

const frequencyOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

export const render = (strokes: ReadonlyArray<Stroke>, options: RenderOptions): Float32Array => {
  const { sampleRate } = options
  const out = new Float32Array(Math.ceil(options.seconds * sampleRate))
  const next = random(options.seed ?? 1)

  for (const stroke of strokes) {
    const f0 = frequencyOf(stroke.midi)
    const velocity = stroke.velocity ?? 0.7
    const begin = Math.floor(stroke.start * sampleRate)
    const length = Math.floor((stroke.duration + 0.4) * sampleRate)
    // Stiffer strings (higher notes) are more inharmonic.
    const stiffness = 0.0002 * 2 ** ((stroke.midi - 60) / 14)
    const partials: Array<{ f: number; a: number; decay: number; phase: number }> = []
    for (let h = 1; h <= 14; h++) {
      const f = h * f0 * Math.sqrt(1 + stiffness * h * h)
      if (f > sampleRate * 0.45) break
      const a = (h === 1 ? options.fundamental ?? 1 : 1) * h ** -1.3 * (0.75 + 0.5 * next())
      partials.push({ f, a, decay: 1.6 / (1 + 0.35 * (h - 1)), phase: next() * Math.PI * 2 })
    }
    for (let i = 0; i < length; i++) {
      const index = begin + i
      if (index >= out.length) break
      const t = i / sampleRate
      const attack = Math.min(1, t / 0.004)
      const released = t - stroke.duration
      const damper = released > 0 ? Math.exp(-released / 0.05) : 1
      let sample = 0
      for (const partial of partials) {
        // A quick first drop, then a slow ring: the two-stage decay of a piano.
        const envelope = 0.6 * Math.exp(-t / (partial.decay * 0.25)) + 0.4 * Math.exp(-t / (partial.decay * 2.5))
        sample += partial.a * envelope * Math.sin(2 * Math.PI * partial.f * t + partial.phase)
      }
      const thump = t < 0.012 ? (next() * 2 - 1) * 0.25 * (1 - t / 0.012) : 0
      out[index] = (out[index] ?? 0) + velocity * 0.25 * attack * damper * (sample + thump)
    }
  }

  for (const click of options.clicks ?? []) {
    const begin = Math.floor(click * sampleRate)
    const length = Math.floor(0.03 * sampleRate)
    for (let i = 0; i < length; i++) {
      const index = begin + i
      if (index >= out.length) break
      const t = i / sampleRate
      out[index] = (out[index] ?? 0) + 0.3 * Math.exp(-t / 0.006) * Math.sin(2 * Math.PI * 2600 * t)
    }
  }

  if (options.noise !== undefined) {
    for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) + (next() * 2 - 1) * options.noise
  }
  return out
}
