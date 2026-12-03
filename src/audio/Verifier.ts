/**
 * Hears notes that sound together.
 *
 * The pitch detector follows one note at a time. Two hands playing at once
 * need a different question: not "what is this note?" but "did this note
 * start?", asked of each key the music calls for. A key that has just been
 * struck shows as its fundamental and the next partials all growing at once
 * in the spectrum, even under other notes.
 *
 * It answers only for the keys it is told to watch, so it cannot say what
 * wrong key was played. A note also passes if the key an octave or a twelfth
 * below it is struck instead, because every partial of the higher note is a
 * partial of the lower one.
 */
import type { NoteOn } from "./NoteTracker.ts"

export const SIZE = 4096
export const HOP = 512

/**
 * How far back a partial is compared with, in frames, to see it grow. By
 * then most of a new note is inside the window, and it shows as clean peaks
 * rather than the smear of a note that has only just begun.
 */
const LOOK_BACK = 6
const HISTORY = LOOK_BACK + 1
/** A note is timed from the frame where its fundamental was this far grown. */
const STARTED = 0.25

export interface VerifierOptions {
  /** How much a partial has to grow over `LOOK_BACK` frames. */
  readonly rise: number
  /** The quietest partial that counts, as a share of the loudest thing in the frame. */
  readonly share: number
  /** The quietest fundamental that counts, as an amplitude. */
  readonly floor: number
  /** How far a fundamental has to stand above the spectrum beside it. */
  readonly peak: number
  /** How far a piano may be from concert pitch, in cents. */
  readonly tuning: number
  /** Seconds before the same key can be heard again. */
  readonly refractory: number
  /** Seconds between a key going down and the frame its fundamental is a quarter grown. */
  readonly delay: number
}

export const defaultOptions: VerifierOptions = {
  rise: 1.6,
  share: 0.04,
  floor: 0.002,
  peak: 2.5,
  tuning: 35,
  refractory: 0.24,
  delay: 0.06
}

/** An in-place radix-2 FFT. `re` and `im` are the same power-of-two length. */
const makeFft = (size: number) => {
  const reverse = new Uint32Array(size)
  const bits = Math.log2(size)
  for (let i = 0; i < size; i++) {
    let r = 0
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b)
    reverse[i] = r
  }
  const cos = new Float32Array(size / 2)
  const sin = new Float32Array(size / 2)
  for (let i = 0; i < size / 2; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / size)
    sin[i] = Math.sin((2 * Math.PI * i) / size)
  }
  return (re: Float32Array, im: Float32Array) => {
    for (let i = 0; i < size; i++) {
      const j = reverse[i]!
      if (j > i) {
        const r = re[i]!
        re[i] = re[j]!
        re[j] = r
        const m = im[i]!
        im[i] = im[j]!
        im[j] = m
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (half * 2)
      for (let start = 0; start < size; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step]!
          const wi = -sin[k * step]!
          const a = start + k
          const b = a + half
          const tr = re[b]! * wr - im[b]! * wi
          const ti = re[b]! * wi + im[b]! * wr
          re[b] = re[a]! - tr
          im[b] = im[a]! - ti
          re[a] = re[a]! + tr
          im[a] = im[a]! + ti
        }
      }
    }
  }
}

interface Watched {
  readonly midi: number
  /** First and last bin of each partial's band. */
  readonly bands: ReadonlyArray<readonly [number, number]>
  /** The level of each partial over the last few frames, newest last. */
  readonly history: Array<Float32Array>
  /** The time of the frame that last showed this key struck. */
  lastHeard: number
}

export interface Verifier {
  readonly hopSeconds: number
  /** Takes one sample at the analysis rate; `time` is that sample's time. */
  readonly append: (sample: number, time: number, emit: (note: NoteOn) => void) => void
}

/**
 * Listens for the start of each key in `watch`. `rate` is the rate the
 * samples arrive at, after any downsampling.
 */
export const makeVerifier = (
  rate: number,
  watch: ReadonlyArray<number>,
  options: VerifierOptions = defaultOptions
): Verifier => {
  const fft = makeFft(SIZE)
  const window = new Float32Array(SIZE)
  for (let i = 0; i < SIZE; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1))
  const ring = new Float32Array(SIZE)
  const re = new Float32Array(SIZE)
  const im = new Float32Array(SIZE)
  const binHz = rate / SIZE
  const top = Math.min(SIZE / 2 - 1, Math.ceil(4500 / binHz))
  const low = Math.max(1, Math.floor(50 / binHz))
  const level = new Float32Array(top + 1)
  const spread = 2 ** (options.tuning / 1200)

  const watched: ReadonlyArray<Watched> = [...new Set(watch)].sort((a, b) => a - b).map((midi) => {
    const f0 = 440 * 2 ** ((midi - 69) / 12)
    const bands = [1, 2, 3].map((partial) => {
      const centre = (f0 * partial) / binHz
      const from = Math.max(low, Math.min(Math.floor((f0 * partial) / spread / binHz), Math.round(centre) - 1))
      const to = Math.min(top, Math.max(Math.ceil((f0 * partial * spread) / binHz), Math.round(centre) + 1))
      return [from, to] as const
    })
    return {
      midi,
      bands,
      history: Array.from({ length: HISTORY }, () => new Float32Array(6)),
      lastHeard: -Infinity
    }
  })

  const times = new Float64Array(HISTORY)
  let written = 0
  let position = 0
  let sinceFrame = 0
  let frames = 0

  const analyse = (time: number, emit: (note: NoteOn) => void) => {
    for (let i = 0; i < SIZE; i++) {
      re[i] = ring[(position + i) % SIZE]! * window[i]!
      im[i] = 0
    }
    fft(re, im)
    let loudest = 0
    for (let bin = low; bin <= top; bin++) {
      // Scaled so that a steady sine of amplitude 1 reads 1.
      const value = (Math.hypot(re[bin]!, im[bin]!) * 4) / SIZE
      level[bin] = value
      if (value > loudest) loudest = value
    }
    frames++

    times.copyWithin(0, 1)
    times[HISTORY - 1] = time

    for (const key of watched) {
      const now = key.history.shift()!
      key.history.push(now)
      // A partial counts where it is a peak of its own: the loudest bin of
      // its band, and louder than the bins either side of the band. The skirt
      // of the next key's partial is loud at the edge of the band but is not
      // a peak in it.
      let fundamentalBin = 0
      key.bands.forEach(([from, to], partial) => {
        let best = 0
        let bestBin = from
        for (let bin = from; bin <= to; bin++) {
          if (level[bin]! > best) {
            best = level[bin]!
            bestBin = bin
          }
        }
        const peak = best > (level[from - 1] ?? 0) && best > (level[to + 1] ?? 0)
        now[partial] = best
        now[partial + 3] = peak ? 1 : 0
        if (partial === 0) fundamentalBin = bestBin
      })
      if (frames < HISTORY || time - key.lastHeard < options.refractory) continue
      const before = key.history[0]!
      const grew = (partial: number): boolean =>
        now[partial + 3] === 1 && now[partial]! >= options.share * loudest &&
        now[partial]! >= options.rise * before[partial]!
      if (now[0]! < options.floor || !grew(0) || !(grew(1) || grew(2))) continue
      // The fundamental also has to stand above the spectrum further out on
      // at least one side, which a thump or a hiss does not.
      const side = (direction: number): number => {
        let sum = 0
        let count = 0
        for (let offset = 4; offset <= 8; offset++) {
          const bin = fundamentalBin + direction * offset
          if (bin >= low && bin <= top) {
            sum += level[bin]!
            count++
          }
        }
        return count === 0 ? Infinity : sum / count
      }
      if (now[0]! < options.peak * Math.min(side(-1), side(1))) continue
      // Time the note from the frame where its fundamental began to grow.
      const started = before[0]! + STARTED * (now[0]! - before[0]!)
      let first = HISTORY - 1
      while (first > 1 && key.history[first - 1]![0]! >= started) first--
      key.lastHeard = time
      emit({ midi: key.midi, time: times[first]! - options.delay })
    }
  }

  const append = (sample: number, time: number, emit: (note: NoteOn) => void) => {
    ring[position] = sample
    position = (position + 1) % SIZE
    written++
    sinceFrame++
    if (sinceFrame >= HOP && written >= SIZE / 2) {
      sinceFrame = 0
      analyse(time, emit)
    }
  }

  return { hopSeconds: HOP / rate, append }
}
