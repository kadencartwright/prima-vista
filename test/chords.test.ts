/**
 * Notes that sound together, heard by the verifier on a synthesized piano.
 */
import { describe, expect, it } from "vitest"
import * as Grading from "#domain/Grading"
import * as Score from "#domain/Score"
import * as Songs from "#domain/Songs"
import { verify } from "./support/listen.ts"
import { render, type RenderOptions, type Stroke } from "./support/piano.ts"

const RATE = 48000

const hear = (
  strokes: ReadonlyArray<Stroke>,
  watch: ReadonlyArray<number>,
  options: Partial<RenderOptions> = {}
) => {
  const seconds = Math.max(...strokes.map((stroke) => stroke.start + stroke.duration)) + 1
  const sampleRate = options.sampleRate ?? RATE
  return verify(render(strokes, { ...options, sampleRate, seconds }), sampleRate, watch)
}

/** Whether a key was heard within a tenth of a second of a moment. */
const heardAt = (heard: ReadonlyArray<{ midi: number; time: number }>, midi: number, time: number): boolean =>
  heard.some((note) => note.midi === midi && Math.abs(note.time - time) < 0.1)

const strokesOf = (score: Score.Score, bpm: number, detune = 0): ReadonlyArray<Stroke> =>
  (["right", "left"] as const).flatMap((hand) =>
    Score.notesOf(score, hand).flatMap((note) =>
      note.pitches.map((pitch) => ({
        midi: pitch.midi + detune,
        start: 1 + Score.secondsAt(note.start, bpm),
        duration: Score.secondsAt(note.duration, bpm) * 0.92,
        // The left hand is played more quietly than the tune.
        velocity: hand === "left" ? 0.45 : 0.7
      }))
    )
  )

const keysOf = (score: Score.Score): ReadonlyArray<number> => [
  ...new Set(Score.onsets(score).flatMap((onset) => onset.targets.map((target) => target.midi)))
]

/** The share of a score's notes that were heard near their moment. */
const recall = (score: Score.Score, heard: ReadonlyArray<{ midi: number; time: number }>, bpm: number): number => {
  const targets = Score.onsets(score).flatMap((onset) =>
    onset.targets.map((target) => ({ midi: target.midi, time: 1 + Score.secondsAt(onset.tick, bpm) }))
  )
  return targets.filter((target) => heardAt(heard, target.midi, target.time)).length / targets.length
}

describe("two notes in one hand", () => {
  const thirds = [[60, 64], [62, 65], [64, 67], [62, 65]].flatMap(([low, high], i) => [
    { midi: low!, start: 1 + i * 0.8, duration: 0.7 },
    { midi: high!, start: 1 + i * 0.8, duration: 0.7 }
  ])

  it("hears both notes of each third, and nothing else", () => {
    const heard = hear(thirds, [60, 62, 64, 65, 67])
    expect(heard).toHaveLength(8)
    for (const stroke of thirds) expect(heardAt(heard, stroke.midi, stroke.start)).toBe(true)
  })

  it("does not hear the note that was left out", () => {
    const heard = hear(thirds.filter((stroke) => stroke.midi !== 65), [60, 62, 64, 65, 67])
    expect(heard.filter((note) => note.midi === 65)).toEqual([])
    expect(heard).toHaveLength(6)
  })

  it("does not hear a neighbouring key played instead", () => {
    // D and F are on the page; C sharp and E are played.
    const heard = hear([{ midi: 61, start: 1, duration: 0.7 }, { midi: 64, start: 1, duration: 0.7 }], [62, 65])
    expect(heard).toEqual([])
  })
})

describe("two hands", () => {
  it("hears a tune over a held bass note", () => {
    const tune = [60, 62, 64, 65].map((midi, i) => ({ midi, start: 1 + i, duration: 0.9 }))
    const heard = hear([{ midi: 48, start: 1, duration: 3.8 }, ...tune], [48, 53, 55, 60, 62, 64, 65])
    expect(heardAt(heard, 48, 1)).toBe(true)
    for (const stroke of tune) expect(heardAt(heard, stroke.midi, stroke.start)).toBe(true)
    expect(heard.filter((note) => note.midi === 48)).toHaveLength(1)
    expect(heard.filter((note) => note.midi === 53 || note.midi === 55)).toEqual([])
  })

  it("does not hear the left hand when only the right is played", () => {
    const tune = [60, 62, 64, 65, 67].map((midi, i) => ({ midi, start: 1 + i * 0.6, duration: 0.55 }))
    const heard = hear(tune, [48, 50, 52, 53, 55, 60, 62, 64, 65, 67])
    expect(heard.filter((note) => note.midi < 60)).toEqual([])
    expect(heard).toHaveLength(5)
  })

  it("times the notes to within a sixteenth of a second", () => {
    const strokes = strokesOf(Songs.lightlyRowTogether, 72)
    const heard = hear(strokes, keysOf(Songs.lightlyRowTogether))
    const offsets = strokes.flatMap((stroke) => {
      const match = heard.find((note) => note.midi === stroke.midi && Math.abs(note.time - stroke.start) < 0.1)
      return match === undefined ? [] : [match.time - stroke.start]
    })
    expect(offsets.length).toBeGreaterThanOrEqual(strokes.length - 1)
    expect(Math.max(...offsets.map(Math.abs))).toBeLessThan(0.0625)
    const mean = offsets.reduce((sum, offset) => sum + offset, 0) / offsets.length
    expect(Math.abs(mean)).toBeLessThan(0.02)
  })
})

describe("the pieces for hands together", () => {
  const pieces = [Songs.maryTogether, Songs.odeToJoyTogether, Songs.lightlyRowTogether, Songs.minuetInGTogether]

  it.each(pieces.map((piece) => [piece.title, piece] as const))("%s is heard through", (_, piece) => {
    const heard = hear(strokesOf(piece, 66), keysOf(piece))
    expect(recall(piece, heard, 66)).toBeGreaterThanOrEqual(0.97)
  })

  it("is heard over a metronome and a noisy room, at 44.1 kHz", () => {
    const piece = Songs.minuetInGTogether
    const clicks = Array.from({ length: 60 }, (_, i) => 1 + (i * 60) / 66)
    const heard = hear(strokesOf(piece, 66), keysOf(piece), { sampleRate: 44100, noise: 0.004, clicks })
    expect(recall(piece, heard, 66)).toBeGreaterThanOrEqual(0.97)
  })

  it("is heard on a piano a quarter of a semitone flat", () => {
    const piece = Songs.odeToJoyTogether
    const heard = hear(strokesOf(piece, 66, -0.25), keysOf(piece))
    expect(recall(piece, heard, 66)).toBeGreaterThanOrEqual(0.95)
  })

  it("is heard on a small microphone that loses the low fundamentals", () => {
    const piece = Songs.maryTogether
    const heard = hear(strokesOf(piece, 66), keysOf(piece), { fundamental: 0.3 })
    expect(recall(piece, heard, 66)).toBeGreaterThanOrEqual(0.97)
  })

  it("grades a clean performance as clean", () => {
    const piece = Songs.minuetInGTogether
    const heard = hear(strokesOf(piece, 66), keysOf(piece))
    const marks = Grading.markTimed(piece, heard, { bpm: 66, origin: 1, now: 1000, lenient: true })
    const summary = Grading.summarize(marks)
    expect(summary.wrong).toBe(0)
    expect(summary.extras).toBe(0)
    expect(summary.missed).toBeLessThanOrEqual(1)
    expect(summary.score).toBeGreaterThanOrEqual(95)
  })

  it("grades a performance without its left hand as missing the left hand", () => {
    const piece = Songs.maryTogether
    const right = strokesOf(piece, 66).filter((stroke) => stroke.velocity === 0.7)
    const heard = hear(right, keysOf(piece))
    const marks = Grading.markTimed(piece, heard, { bpm: 66, origin: 1, now: 1000, lenient: true })
    const kinds = Score.onsets(piece).flatMap((onset) =>
      onset.targets.map((target) => [target.hand, marks.byTarget.get(Grading.targetKey(target))?.kind] as const)
    )
    expect(kinds.filter(([hand]) => hand === "left").every(([, kind]) => kind === "missed")).toBe(true)
    expect(kinds.filter(([hand, kind]) => hand === "right" && kind !== "good")).toEqual([])
  })
})

describe("marking leniently", () => {
  const score = Score.make({ title: "Thirds", beats: 4, right: "C4+E4:h D4+F4:h" })

  it("waits for every note of a chord, and takes no notice of other keys", () => {
    const first = Grading.markStep(score, [{ midi: 60, time: 1 }, { midi: 72, time: 1.01 }], { lenient: true })
    expect(first.position).toBe(0)
    const second = Grading.markStep(score, [{ midi: 60, time: 1 }, { midi: 72, time: 1.01 }, { midi: 64, time: 1.02 }], {
      lenient: true
    })
    expect(second.position).toBe(1)
    expect(Grading.summarize(second.marks).retried).toBe(0)
  })

  it("does not let what sounds with one chord count for the next", () => {
    // F4 is reported with the first chord, as an overtone might be.
    const heard = [{ midi: 60, time: 1 }, { midi: 64, time: 1.01 }, { midi: 65, time: 1.02 }, { midi: 62, time: 2 }]
    const state = Grading.markStep(score, heard, { lenient: true })
    expect(state.position).toBe(1)
    expect(state.marks.complete).toBe(false)
  })
})
