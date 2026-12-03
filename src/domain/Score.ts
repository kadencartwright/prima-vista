/**
 * A piece of music small enough for a beginner: one line per hand, in one key
 * and one time signature.
 *
 * Time is counted in ticks, twelve to a quarter note, so every value used here
 * (down to a sixteenth, and triplets if they are ever wanted) is a whole
 * number.
 */
import { Schema } from "effect"
import * as Pitch from "./Pitch.ts"

export const TICKS_PER_QUARTER = 12

export const Hand = Schema.Literals(["right", "left"])
export type Hand = typeof Hand.Type

export const Note = Schema.Struct({
  /** The keys struck together. Empty for a rest. */
  pitches: Schema.Array(Pitch.Pitch),
  /** Ticks from the first barline. A pickup starts below zero. */
  start: Schema.Number,
  duration: Schema.Number,
  /** A fingering to print over the note, 1 (thumb) to 5. */
  finger: Schema.NullOr(Schema.Number)
})
export type Note = typeof Note.Type

export const Layout = Schema.Literals(["treble", "bass", "grand"])
export type Layout = typeof Layout.Type

export const Score = Schema.Struct({
  title: Schema.String,
  /** Which staves are drawn. */
  layout: Layout,
  /** Beats in a bar. The beat is always a quarter note. */
  beats: Schema.Number,
  /** Sharps in the key signature, or minus the number of flats. */
  key: Schema.Number,
  /** Ticks of music before the first full bar. */
  pickup: Schema.Number,
  /** Full bars after the pickup. */
  bars: Schema.Number,
  right: Schema.Array(Note),
  left: Schema.Array(Note)
})
export type Score = typeof Score.Type

const DURATIONS: Record<string, number> = {
  w: 48,
  "h.": 36,
  h: 24,
  "q.": 18,
  q: 12,
  "e.": 9,
  e: 6,
  s: 3
}

export const durationTicks = (symbol: string): number => {
  const ticks = DURATIONS[symbol]
  if (ticks === undefined) throw new Error(`Not a note value: "${symbol}"`)
  return ticks
}

export const barTicks = (score: Pick<Score, "beats">): number => score.beats * TICKS_PER_QUARTER

/** Where the music starts: zero, or minus the pickup. */
export const startTick = (score: Pick<Score, "pickup">): number => 0 - score.pickup

export const endTick = (score: Pick<Score, "beats" | "bars">): number => score.bars * barTicks(score)

export const notesOf = (score: Score, hand: Hand): ReadonlyArray<Note> => hand === "right" ? score.right : score.left

/**
 * Parses one hand's line. Notes are `pitch:value`, rests are `r:value`, keys
 * struck together are joined with `+`, and `@3` adds a fingering:
 *
 *     C4:q D4:q E4:h | r:q G4:q C4+E4:h@1
 *
 * Barlines are optional and only checked: each `|` must fall on a barline.
 */
export const parseLine = (
  text: string,
  options: { readonly beats: number; readonly pickup?: number }
): ReadonlyArray<Note> => {
  const bar = options.beats * TICKS_PER_QUARTER
  const notes: Array<Note> = []
  let tick = 0 - (options.pickup ?? 0)
  for (const token of text.split(/\s+/).filter((part) => part !== "")) {
    if (token === "|") {
      if (((tick % bar) + bar) % bar !== 0) {
        throw new Error(`Barline off the beat at tick ${tick} in "${text}"`)
      }
      continue
    }
    const match = /^([^:@]+):([a-z.]+)(?:@([1-5]))?$/.exec(token)
    if (match === null) throw new Error(`Not a note: "${token}"`)
    const duration = durationTicks(match[2] ?? "")
    const pitches = match[1] === "r" ? [] : (match[1] ?? "").split("+").map(Pitch.parse)
    notes.push({
      pitches: [...pitches].sort((a, b) => a.midi - b.midi),
      start: tick,
      duration,
      finger: match[3] === undefined ? null : Number(match[3])
    })
    tick += duration
  }
  return notes
}

/** The last tick a line reaches. */
const lineEnd = (notes: ReadonlyArray<Note>): number => {
  const last = notes[notes.length - 1]
  return last === undefined ? 0 : last.start + last.duration
}

export interface ScoreSource {
  readonly title: string
  readonly beats: number
  readonly key?: number
  /** Value of the pickup, as a note value such as `q`. */
  readonly pickup?: string
  readonly right?: string
  readonly left?: string
}

/** Builds a score from one line of text per hand. */
export const make = (source: ScoreSource): Score => {
  const pickup = source.pickup === undefined ? 0 : durationTicks(source.pickup)
  const options = { beats: source.beats, pickup }
  const right = source.right === undefined ? [] : parseLine(source.right, options)
  const left = source.left === undefined ? [] : parseLine(source.left, options)
  const bar = source.beats * TICKS_PER_QUARTER
  const end = Math.max(lineEnd(right), lineEnd(left))
  return {
    title: source.title,
    layout: source.right === undefined ? "bass" : source.left === undefined ? "treble" : "grand",
    beats: source.beats,
    key: source.key ?? 0,
    pickup,
    bars: Math.max(1, Math.ceil(end / bar)),
    right,
    left
  }
}

/** One key the player has to strike, and where its note is in the score. */
export interface Target {
  readonly midi: number
  readonly pitch: Pitch.Pitch
  readonly hand: Hand
  /** Index into that hand's notes. */
  readonly index: number
}

/** Everything struck at one moment. */
export interface Onset {
  readonly tick: number
  readonly targets: ReadonlyArray<Target>
}

/** The moments a key is struck, in order, across both hands. */
export const onsets = (score: Score): ReadonlyArray<Onset> => {
  const byTick = new Map<number, Array<Target>>()
  for (const hand of ["right", "left"] as const) {
    notesOf(score, hand).forEach((note, index) => {
      for (const pitch of note.pitches) {
        const targets = byTick.get(note.start) ?? []
        targets.push({ midi: pitch.midi, pitch, hand, index })
        byTick.set(note.start, targets)
      }
    })
  }
  return [...byTick.entries()]
    .sort(([a], [b]) => a - b)
    .map(([tick, targets]) => ({ tick, targets: targets.sort((a, b) => a.midi - b.midi) }))
}

/**
 * Whether more than one key ever sounds at once: a chord, or one hand holding
 * a note while the other moves. A microphone can follow a single line much
 * more surely than it can pick notes out of a chord.
 */
export const isPolyphonic = (score: Score): boolean => {
  const spans = [...score.right, ...score.left]
    .filter((note) => note.pitches.length > 0)
    .sort((a, b) => a.start - b.start)
  if (spans.some((note) => note.pitches.length > 1)) return true
  return spans.some((note, i) => {
    const next = spans[i + 1]
    return next !== undefined && next.start < note.start + note.duration
  })
}

/** Seconds from the first barline to a tick, at a tempo. */
export const secondsAt = (tick: number, bpm: number): number => (tick / TICKS_PER_QUARTER) * (60 / bpm)

/** Lowest and highest key in the score. */
export const range = (score: Score): { readonly low: number; readonly high: number } => {
  const midis = [...score.right, ...score.left].flatMap((note) => note.pitches.map((pitch) => pitch.midi))
  return midis.length === 0
    ? { low: Pitch.MIDDLE_C, high: Pitch.MIDDLE_C }
    : { low: Math.min(...midis), high: Math.max(...midis) }
}
