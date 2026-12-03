/**
 * Cuts incoming audio into overlapping windows and measures each one.
 *
 * This is the part of the detector that runs on the audio thread. It has no
 * dependencies on the browser, so the tests feed it synthesized piano notes.
 */
import type { Frame, NoteOn } from "./NoteTracker.ts"
import { makeVerifier } from "./Verifier.ts"
import { makeYin } from "./yin.ts"

/** What the audio thread posts to the page. */
export type DetectorMessage =
  | { readonly frame: Frame }
  /** A watched key was struck. */
  | { readonly note: NoteOn }

export interface Analyzer {
  /** The rate the analysis runs at, after downsampling. */
  readonly rate: number
  /** Seconds between frames. */
  readonly hopSeconds: number
  /**
   * Takes a block of samples whose first sample is at `time` on the audio
   * clock, and calls `emit` for each window it completes. When keys are
   * being watched, `heard` is called as each of them is struck.
   */
  readonly push: (
    block: Float32Array,
    time: number,
    emit: (frame: Frame) => void,
    heard?: (note: NoteOn) => void
  ) => void
}

const WINDOW = 1024
const HOP = 512

/**
 * The lowest and highest pitch the detector looks for: B1 to about G6, well
 * beyond the course at both ends. A narrower search makes octave slips rarer.
 */
export const MIN_HZ = 58
export const MAX_HZ = 1600

/**
 * `watch` lists keys to listen for under other notes: see `Verifier`. With
 * none, only the single-note frames are made.
 */
export const makeAnalyzer = (sampleRate: number, watch: ReadonlyArray<number> = []): Analyzer => {
  // Nothing a piano's fundamental needs lives above 12 kHz, and half the
  // samples is a quarter of the work.
  const factor = sampleRate >= 32000 ? 2 : 1
  const rate = sampleRate / factor
  const yin = makeYin({ sampleRate: rate, window: WINDOW, minHz: MIN_HZ, maxHz: MAX_HZ, threshold: 0.15 })
  const verifier = watch.length === 0 ? undefined : makeVerifier(rate, watch)
  const nobody = () => {}
  const size = yin.size
  const buffer = new Float32Array(size + HOP * 8)
  let filled = 0
  let sinceFrame = 0
  // The last two input samples, for the filter that goes with downsampling.
  let previous = 0
  let pending: number | null = null

  const analyse = (time: number, emit: (frame: Frame) => void) => {
    const offset = filled - size
    let energy = 0
    for (let i = filled - WINDOW; i < filled; i++) {
      const sample = buffer[i] ?? 0
      energy += sample * sample
    }
    const rms = Math.sqrt(energy / WINDOW)
    // Silence has no pitch worth the arithmetic.
    const estimate = rms < 0.0005 ? { hz: 0, clarity: 0 } : yin.detect(buffer, offset)
    emit({ time, hz: estimate.hz, clarity: estimate.clarity, rms })
  }

  const append = (sample: number, time: number, emit: (frame: Frame) => void) => {
    if (filled === buffer.length) {
      // Keep the newest `size` samples and make room after them.
      buffer.copyWithin(0, filled - size, filled)
      filled = size
    }
    buffer[filled++] = sample
    sinceFrame++
    if (sinceFrame >= HOP && filled >= size) {
      sinceFrame = 0
      analyse(time, emit)
    }
  }

  const push: Analyzer["push"] = (block, time, emit, heard = nobody) => {
    for (let i = 0; i < block.length; i++) {
      const sample = block[i] ?? 0
      const at = time + i / sampleRate
      if (factor === 1) {
        append(sample, at, emit)
        verifier?.append(sample, at, heard)
      } else if (pending === null) {
        pending = sample
      } else {
        // A three-tap low-pass (1, 2, 1) before keeping every second sample.
        const kept = (previous + 2 * pending + sample) / 4
        append(kept, at, emit)
        verifier?.append(kept, at, heard)
        previous = sample
        pending = null
      }
    }
  }

  return { rate, hopSeconds: HOP / rate, push }
}
