import { describe, expect, it } from "vitest"
import { makeYin } from "#audio/yin"
import { frequencyOfMidi } from "#domain/Pitch"
import { listen } from "./support/listen.ts"
import { render, type Stroke } from "./support/piano.ts"

const RATE = 48000

const melody = (midis: ReadonlyArray<number>, gap: number, hold = gap * 0.9, start = 0.5): Array<Stroke> =>
  midis.map((midi, i) => ({ midi, start: start + i * gap, duration: hold }))

const cents = (hz: number, midi: number): number => 1200 * Math.log2(hz / frequencyOfMidi(midi))

describe("yin", () => {
  it("finds the pitch of a steady tone across the keyboard", () => {
    const yin = makeYin({ sampleRate: 24000, window: 1024, minHz: 58, maxHz: 1600, threshold: 0.15 })
    for (const midi of [36, 41, 48, 55, 60, 64, 69, 76, 84, 88]) {
      const hz = frequencyOfMidi(midi)
      const samples = new Float32Array(yin.size)
      for (let i = 0; i < samples.length; i++) {
        const t = i / 24000
        samples[i] = Math.sin(2 * Math.PI * hz * t) + 0.5 * Math.sin(2 * Math.PI * 2 * hz * t) +
          0.3 * Math.sin(2 * Math.PI * 3 * hz * t)
      }
      const estimate = yin.detect(samples)
      expect(Math.abs(cents(estimate.hz, midi)), `midi ${midi}`).toBeLessThan(8)
      expect(estimate.clarity).toBeGreaterThan(0.9)
    }
  })

  it("reports noise as unclear", () => {
    const yin = makeYin({ sampleRate: 24000, window: 1024, minHz: 58, maxHz: 1600, threshold: 0.15 })
    const samples = new Float32Array(yin.size)
    let seed = 7
    for (let i = 0; i < samples.length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      samples[i] = seed / 0x3fffffff - 1
    }
    expect(yin.detect(samples).clarity).toBeLessThan(0.6)
  })
})

describe("listening to a piano", () => {
  const expectNotes = (
    heard: ReadonlyArray<{ midi: number; time: number }>,
    strokes: ReadonlyArray<Stroke>,
    tolerance = 0.05
  ) => {
    expect(heard.map((note) => note.midi)).toEqual(strokes.map((stroke) => stroke.midi))
    heard.forEach((note, i) => {
      expect(Math.abs(note.time - (strokes[i]?.start ?? 0)), `note ${i} at ${note.time}`).toBeLessThan(tolerance)
    })
  }

  it("hears a five-finger melody, note for note and on time", () => {
    const strokes = melody([60, 62, 64, 65, 67, 65, 64, 62, 60], 0.5)
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 6 }), RATE), strokes)
  })

  it("hears the same key struck again", () => {
    const strokes = melody([60, 60, 67, 67, 69, 69, 67], 0.5, 0.42)
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 5 }), RATE), strokes)
  })

  it("hears repeated eighth notes", () => {
    const strokes = melody([64, 64, 64, 64, 62, 62, 62, 62], 0.3, 0.24)
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 4 }), RATE), strokes)
  })

  it("hears legato playing, each note held into the next", () => {
    const strokes = melody([60, 64, 67, 72, 67, 64, 60], 0.45, 0.5)
    // While two notes overlap, the new one takes a little longer to show.
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 5 }), RATE), strokes, 0.09)
  })

  it("hears a bass line, even when the fundamental barely reaches the microphone", () => {
    const strokes = melody([48, 50, 52, 53, 55, 43, 45, 47, 48], 0.5)
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 6, fundamental: 0.15 }), RATE), strokes)
  })

  it("hears the top of the treble staff", () => {
    const strokes = melody([72, 74, 76, 77, 79, 77, 76, 74, 72], 0.4)
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 5 }), RATE), strokes)
  })

  it("ignores the metronome and room noise", () => {
    const strokes = melody([60, 62, 64, 62, 60, 67, 65, 64], 0.5)
    const clicks = Array.from({ length: 12 }, (_, i) => 0.5 + i * 0.5)
    const audio = render(strokes, { sampleRate: RATE, seconds: 6.5, clicks, noise: 0.004 })
    expectNotes(listen(audio, RATE), strokes)
  })

  it("hears nothing in clicks and noise alone", () => {
    const clicks = Array.from({ length: 8 }, (_, i) => 0.25 + i * 0.5)
    expect(listen(render([], { sampleRate: RATE, seconds: 4.5, clicks, noise: 0.01 }), RATE)).toEqual([])
  })

  it("hears one note for one long key press", () => {
    const strokes: Array<Stroke> = [{ midi: 55, start: 0.5, duration: 3.5 }, { midi: 60, start: 4.2, duration: 3 }]
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 8 }), RATE), strokes)
  })

  it("works at 44.1 kHz", () => {
    const strokes = melody([57, 60, 64, 60, 57], 0.5)
    expectNotes(listen(render(strokes, { sampleRate: 44100, seconds: 4 }), 44100), strokes)
  })

  it("hears soft and loud notes side by side", () => {
    const strokes: Array<Stroke> = [
      { midi: 60, start: 0.5, duration: 0.45, velocity: 0.9 },
      { midi: 62, start: 1.0, duration: 0.45, velocity: 0.15 },
      { midi: 64, start: 1.5, duration: 0.45, velocity: 0.8 },
      { midi: 62, start: 2.0, duration: 0.45, velocity: 0.12 },
      { midi: 60, start: 2.5, duration: 0.6, velocity: 0.5 }
    ]
    expectNotes(listen(render(strokes, { sampleRate: RATE, seconds: 4 }), RATE), strokes)
  })
})
