/**
 * The YIN pitch detector (de Cheveigné and Kawahara, 2002).
 *
 * YIN looks for the lag at which a signal best matches a delayed copy of
 * itself. That lag is the period of the note, whether or not the fundamental
 * is the loudest thing in the sound, which matters for a piano heard through
 * a laptop microphone: the low notes arrive as mostly overtones.
 *
 * It follows one note at a time. Two notes sounding together have no single
 * period, so chords are checked another way (see `Verifier.ts`).
 */

export interface YinOptions {
  readonly sampleRate: number
  /** Samples compared at each lag. */
  readonly window: number
  readonly minHz: number
  readonly maxHz: number
  /** How good a match has to be before the first one is taken (0 to 1). */
  readonly threshold: number
}

export interface PitchEstimate {
  /** 0 when no lag gave a match. */
  readonly hz: number
  /** 1 for a perfectly periodic signal, 0 for noise. */
  readonly clarity: number
}

export interface Yin {
  /** How many samples `detect` reads. */
  readonly size: number
  /** Estimates the pitch of the first `size` samples of `samples`, from `offset`. */
  readonly detect: (samples: Float32Array, offset?: number) => PitchEstimate
}

export const makeYin = (options: YinOptions): Yin => {
  const maxLag = Math.ceil(options.sampleRate / options.minHz)
  const minLag = Math.max(2, Math.floor(options.sampleRate / options.maxHz))
  const window = options.window
  const difference = new Float32Array(maxLag + 2)

  const detect = (samples: Float32Array, offset = 0): PitchEstimate => {
    // The difference function, normalised by its running mean so that small
    // lags are not favoured just for being small.
    let running = 0
    difference[0] = 1
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let sum = 0
      for (let i = 0; i < window; i++) {
        const delta = (samples[offset + i] ?? 0) - (samples[offset + i + lag] ?? 0)
        sum += delta * delta
      }
      running += sum
      difference[lag] = running === 0 ? 1 : (sum * lag) / running
    }

    // The first dip under the threshold, followed down to its lowest point.
    let lag = -1
    for (let candidate = minLag; candidate <= maxLag; candidate++) {
      if ((difference[candidate] ?? 1) < options.threshold) {
        while (candidate + 1 <= maxLag && (difference[candidate + 1] ?? 1) < (difference[candidate] ?? 1)) candidate++
        lag = candidate
        break
      }
    }
    if (lag < 0) {
      // Nothing clear: report the best lag there is, with its poor clarity.
      let best = minLag
      for (let candidate = minLag; candidate <= maxLag; candidate++) {
        if ((difference[candidate] ?? 1) < (difference[best] ?? 1)) best = candidate
      }
      lag = best
    }

    // A parabola through the dip and its neighbours finds the lag between samples.
    const before = difference[lag - 1] ?? 1
    const at = difference[lag] ?? 1
    const after = difference[lag + 1] ?? 1
    const curve = before - 2 * at + after
    const shift = curve === 0 ? 0 : Math.max(-1, Math.min(1, (before - after) / (2 * curve)))
    const clarity = Math.max(0, Math.min(1, 1 - at))
    return { hz: options.sampleRate / (lag + shift), clarity }
  }

  return { size: window + maxLag + 2, detect }
}
