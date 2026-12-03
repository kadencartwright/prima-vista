/**
 * Marks a performance against the score.
 *
 * Both ways of practising come down to the same question for each key the
 * score asks for: was it struck, and when? "In time" plays against the
 * metronome and marks the timing as well; "note by note" waits for each note
 * and only counts wrong tries.
 *
 * Only the start of each note is marked. A piano note dies away by itself, so
 * how long a key was held cannot be heard reliably through a microphone.
 */
import { Schema } from "effect"
import type { Onset, Score, Target } from "./Score.ts"
import { onsets, secondsAt } from "./Score.ts"

/** A key that was struck, and when, in seconds on the audio clock. */
export interface Heard {
  readonly midi: number
  readonly time: number
}

export const MarkKind = Schema.Literals([
  /** Not reached yet. */
  "pending",
  /** The note being waited for. */
  "current",
  /** The right key, on the beat, a little before it, or a little after. */
  "good",
  "early",
  "late",
  /** The right key, after one or more wrong tries. */
  "retried",
  /** Another key was struck in its place. */
  "wrong",
  "missed"
])
export type MarkKind = typeof MarkKind.Type

export const Mark = Schema.Struct({
  kind: MarkKind,
  /** For a right key played in time: seconds late (negative for early). */
  offset: Schema.Number,
  /** For a wrong key: the key that was struck. */
  played: Schema.NullOr(Schema.Number),
  /** For a retried note: how many wrong keys came first. */
  tries: Schema.Number
})
export type Mark = typeof Mark.Type

const mark = (kind: MarkKind, detail: Partial<Omit<Mark, "kind">> = {}): Mark => ({
  kind,
  offset: detail.offset ?? 0,
  played: detail.played ?? null,
  tries: detail.tries ?? 0
})

export const targetKey = (target: Pick<Target, "hand" | "index" | "midi">): string =>
  `${target.hand}:${target.index}:${target.midi}`

export interface Marks {
  /** One mark per key the score asks for, by `targetKey`. */
  readonly byTarget: ReadonlyMap<string, Mark>
  /** Keys struck that the score did not ask for. */
  readonly extras: number
  /** Whether every note has been marked. */
  readonly complete: boolean
}

export interface TimedOptions {
  readonly bpm: number
  /** The audio-clock time of the first barline. */
  readonly origin: number
  /** The audio-clock time now: notes whose moment has passed become missed. */
  readonly now: number
  /** Count a key in any octave as the right one. */
  readonly anyOctave?: boolean
  /**
   * Take no notice of keys the score did not ask for. Set when the listener
   * can only confirm the notes it expects, as it does for hands together.
   */
  readonly lenient?: boolean
}

const samePitch = (heard: number, wanted: number, anyOctave: boolean): boolean =>
  anyOctave ? (((heard - wanted) % 12) + 12) % 12 === 0 : heard === wanted

/** How far from the beat still counts as on it, in seconds. */
export const goodTolerance = (bpm: number): number => Math.min(0.16, Math.max(0.08, (60 / bpm) * 0.15))

/**
 * How far from its moment a note may be and still be matched to it: half the
 * gap to its nearest neighbour, so no two notes compete for one key press.
 */
const windowsOf = (times: ReadonlyArray<number>, beat: number): ReadonlyArray<number> =>
  times.map((time, i) => {
    const before = i === 0 ? Infinity : time - (times[i - 1] ?? time)
    const after = i === times.length - 1 ? Infinity : (times[i + 1] ?? time) - time
    return Math.min(0.45, 0.5 * Math.min(before, after, beat * 2))
  })

/** Marks a performance played against the metronome. */
export const markTimed = (score: Score, heard: ReadonlyArray<Heard>, options: TimedOptions): Marks => {
  const all = onsets(score)
  const beat = 60 / options.bpm
  const times = all.map((onset) => options.origin + secondsAt(onset.tick, options.bpm))
  const windows = windowsOf(times, beat)
  const tolerance = goodTolerance(options.bpm)
  const used = new Array<boolean>(heard.length).fill(false)
  const byTarget = new Map<string, Mark>()

  // Right keys first, so a wrong key struck nearby cannot take a note's place.
  all.forEach((onset, i) => {
    const time = times[i] ?? 0
    const window = windows[i] ?? 0
    for (const target of onset.targets) {
      let best = -1
      heard.forEach((event, j) => {
        if (used[j] || !samePitch(event.midi, target.midi, options.anyOctave ?? false)) return
        const distance = Math.abs(event.time - time)
        if (distance > window) return
        if (best < 0 || distance < Math.abs((heard[best]?.time ?? 0) - time)) best = j
      })
      const event = heard[best]
      if (event === undefined) continue
      used[best] = true
      const offset = event.time - time
      byTarget.set(targetKey(target), mark(Math.abs(offset) <= tolerance ? "good" : offset < 0 ? "early" : "late", { offset }))
    }
  })

  // Then any other key struck where a note should have been.
  all.forEach((onset, i) => {
    const time = times[i] ?? 0
    const window = windows[i] ?? 0
    for (const target of onset.targets) {
      const key = targetKey(target)
      if (byTarget.has(key)) continue
      const j = options.lenient === true
        ? -1
        : heard.findIndex((event, index) => !used[index] && Math.abs(event.time - time) <= window)
      const event = heard[j]
      if (event !== undefined) {
        used[j] = true
        byTarget.set(key, mark("wrong", { played: event.midi }))
      } else {
        byTarget.set(key, mark(options.now > time + window ? "missed" : "pending"))
      }
    }
  })

  // In score order, whichever pass marked them.
  const ordered = new Map<string, Mark>()
  for (const onset of all) {
    for (const target of onset.targets) {
      const key = targetKey(target)
      ordered.set(key, byTarget.get(key) ?? mark("pending"))
    }
  }
  const marks = [...ordered.values()]
  return {
    byTarget: ordered,
    extras: options.lenient === true
      ? 0
      : used.filter((taken, j) => !taken && (heard[j]?.time ?? 0) < options.now - 0.5).length,
    complete: marks.every((each) => each.kind !== "pending")
  }
}

/** The least time between two strikes of one key, in seconds. */
const REPEAT_GAP = 0.12

export interface StepState {
  readonly marks: Marks
  /** The onset being waited for, or the number of onsets when finished. */
  readonly position: number
}

/**
 * Marks a performance played note by note: each key the score asks for is
 * waited for, and any other key counts as a wrong try.
 */
export const markStep = (
  score: Score,
  heard: ReadonlyArray<Heard>,
  options: { readonly anyOctave?: boolean; readonly lenient?: boolean } = {}
): StepState => {
  const all = onsets(score)
  const byTarget = new Map<string, Mark>()
  let position = 0
  let remaining = new Set((all[0]?.targets ?? []).map((target) => target.midi))
  let tries = 0
  // The last wrong key struck for the note being waited on.
  let slip: number | null = null
  let extras = 0
  let advancedAt = -Infinity
  const matches = (midi: number, onset: Onset | undefined): boolean =>
    onset !== undefined && onset.targets.some((target) => samePitch(midi, target.midi, options.anyOctave ?? false))

  for (const event of heard) {
    const onset = all[position]
    if (onset === undefined) {
      if (options.lenient !== true) extras++
      continue
    }
    const wanted = [...remaining].find((midi) => samePitch(event.midi, midi, options.anyOctave ?? false))
    // One key press can be heard twice. When the same note is wanted again,
    // the second one has to come a moment later to count.
    // A lenient listener also reports keys that only sound like they were
    // struck, at the same moment as the real ones: none of them may count
    // for the next note.
    const echo = (options.lenient === true || matches(event.midi, all[position - 1])) &&
      event.time - advancedAt < REPEAT_GAP
    if (wanted !== undefined && !echo) {
      remaining.delete(wanted)
      if (remaining.size === 0) {
        for (const target of onset.targets) {
          byTarget.set(targetKey(target), tries === 0 ? mark("good") : mark("retried", { tries }))
        }
        position++
        advancedAt = event.time
        tries = 0
        slip = null
        remaining = new Set((all[position]?.targets ?? []).map((target) => target.midi))
      }
    } else if (echo || matches(event.midi, onset) || matches(event.midi, all[position - 1])) {
      // The note just played, heard again: a held key ringing on is not a mistake.
    } else if (options.lenient !== true) {
      tries++
      slip = event.midi
    }
  }

  all.forEach((onset, i) => {
    for (const target of onset.targets) {
      const key = targetKey(target)
      if (byTarget.has(key)) continue
      // The note being waited on shows the wrong key that was struck for it.
      byTarget.set(key, i === position ? mark("current", { tries, played: slip }) : mark("pending"))
    }
  })
  return { marks: { byTarget, extras, complete: position >= all.length }, position }
}

export const Summary = Schema.Struct({
  total: Schema.Number,
  good: Schema.Number,
  early: Schema.Number,
  late: Schema.Number,
  retried: Schema.Number,
  wrong: Schema.Number,
  missed: Schema.Number,
  extras: Schema.Number,
  /** 0 to 100. */
  score: Schema.Number,
  /** The middle timing error of the right notes, in seconds late. */
  bias: Schema.Number
})
export type Summary = typeof Summary.Type

const median = (values: ReadonlyArray<number>): number => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1
    ? sorted[middle] ?? 0
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

// What each mark is worth. A right note off the beat still earns most of the
// credit: finding the note is the harder half of reading.
const WORTH: Record<MarkKind, number> = {
  good: 1,
  early: 0.7,
  late: 0.7,
  retried: 0.5,
  wrong: 0,
  missed: 0,
  pending: 0,
  current: 0
}

export const summarize = (marks: Marks): Summary => {
  const all = [...marks.byTarget.values()]
  const count = (kind: MarkKind) => all.filter((each) => each.kind === kind).length
  const offsets = all.flatMap((each) =>
    each.kind === "good" || each.kind === "early" || each.kind === "late" ? [each.offset] : []
  )
  const earned = all.reduce((sum, each) => sum + WORTH[each.kind], 0)
  return {
    total: all.length,
    good: count("good"),
    early: count("early"),
    late: count("late"),
    retried: count("retried"),
    wrong: count("wrong"),
    missed: count("missed"),
    extras: marks.extras,
    score: all.length === 0 ? 0 : Math.round((100 * earned) / all.length),
    bias: median(offsets)
  }
}

export const PracticeMode = Schema.Literals(["step", "tempo"])
export type PracticeMode = typeof PracticeMode.Type

/**
 * Stars for an attempt. Playing in time can earn three, and the third needs
 * the lesson's tempo. Note by note earns one: the notes are right, the rhythm
 * is still to come.
 */
export const starsFor = (
  summary: Summary,
  attempt: { readonly mode: PracticeMode; readonly bpm: number; readonly targetBpm: number }
): number => {
  if (attempt.mode === "step") return summary.score >= 80 ? 1 : 0
  if (summary.score >= 95) return attempt.bpm >= attempt.targetBpm ? 3 : 2
  if (summary.score >= 80) return 2
  return summary.score >= 60 ? 1 : 0
}
