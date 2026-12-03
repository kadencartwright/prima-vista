/**
 * Writes a fresh exercise from a lesson's rules.
 *
 * Sight reading is reading music you have not seen, so a lesson is not a
 * fixed page: it is a set of rules (which notes, how far they may jump, which
 * rhythms) and a seed. The same seed always gives the same exercise.
 */
import * as Pitch from "./Pitch.ts"
import type { Hand, Note, Score } from "./Score.ts"
import { durationTicks, TICKS_PER_QUARTER } from "./Score.ts"

export interface HandSpec {
  /** The notes this hand may play, lowest first, as `C4`, `F#4`. */
  readonly pool: ReadonlyArray<string>
  /** Notes to use more often, usually the ones the lesson introduces. */
  readonly focus?: ReadonlyArray<string>
  /** The note the hand starts near and ends on. Defaults to the lowest. */
  readonly home?: string
  /**
   * The note under the thumb, for the fingering printed on the first note.
   * Defaults to a five-finger position on the pool's lowest note.
   */
  readonly thumb?: string
}

export interface Spec {
  readonly beats: number
  readonly key?: number
  readonly bars: number
  readonly right?: HandSpec
  readonly left?: HandSpec
  /**
   * The furthest the melody may move at once, counted in notes of the pool:
   * 1 is steps only, 2 allows skips, and so on.
   */
  readonly maxLeap: number
  /**
   * Rhythms for one bar, as note values: `q q h`. A value starting with `r`
   * is a rest: `q rq h`.
   */
  readonly rhythms: ReadonlyArray<string>
  /** Rhythms for the last bar. Defaults to one long note. */
  readonly endings?: ReadonlyArray<string>
  /**
   * With both hands: `alternate` passes the melody from hand to hand, one
   * hand at a time. `drone` and `harmony` play both hands together: the left
   * holds one note a bar under the right hand's melody (`drone`), or the hands
   * move in step an octave or a tenth apart (`parallel`).
   */
  readonly texture?: "alternate" | "drone" | "parallel"
  /** How many bars a hand keeps the melody before passing it on. */
  readonly phrase?: number
  /** Two notes at once in one hand: the chance (0 to 1) a long note gets one. */
  readonly doubleStops?: number
}

/** A small seeded generator (mulberry32): the same seed, the same numbers. */
export const random = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <A>(next: () => number, items: ReadonlyArray<A>): A => {
  const item = items[Math.floor(next() * items.length)]
  if (item === undefined) throw new Error("Nothing to pick from")
  return item
}

const weighted = <A>(next: () => number, items: ReadonlyArray<readonly [A, number]>): A => {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = next() * total
  for (const [item, weight] of items) {
    roll -= weight
    if (roll <= 0) return item
  }
  const last = items[items.length - 1]
  if (last === undefined) throw new Error("Nothing to pick from")
  return last[0]
}

interface Value {
  readonly ticks: number
  readonly rest: boolean
}

const parseRhythm = (rhythm: string): ReadonlyArray<Value> =>
  rhythm.split(/\s+/).filter((part) => part !== "").map((part) =>
    part.startsWith("r") && part.length > 1
      ? { ticks: durationTicks(part.slice(1)), rest: true }
      : { ticks: durationTicks(part), rest: false }
  )

const DEFAULT_ENDINGS: Record<number, ReadonlyArray<string>> = {
  2: ["h"],
  3: ["h."],
  4: ["w"]
}

// How likely each move is, by its size in pool notes. Steps are the bulk of
// any singable melody, and a repeated note is the easiest thing to read.
const MOVE_WEIGHTS = [1.4, 5, 2.2, 1.1, 0.8, 0.5, 0.4, 0.4]

interface Walker {
  readonly pool: ReadonlyArray<Pitch.Pitch>
  readonly focus: ReadonlySet<number>
  readonly home: number
  position: number
  repeats: number
}

const walker = (spec: HandSpec): Walker => {
  const pool = spec.pool.map(Pitch.parse)
  const homeMidi = Pitch.parse(spec.home ?? spec.pool[0] ?? "C4").midi
  const home = Math.max(0, pool.findIndex((pitch) => pitch.midi === homeMidi))
  return {
    pool,
    focus: new Set((spec.focus ?? []).map((name) => Pitch.parse(name).midi)),
    home,
    position: home,
    repeats: 0
  }
}

const step = (next: () => number, walk: Walker, maxLeap: number): Pitch.Pitch => {
  const moves: Array<readonly [number, number]> = []
  for (let delta = -maxLeap; delta <= maxLeap; delta++) {
    const target = walk.position + delta
    const pitch = walk.pool[target]
    if (pitch === undefined) continue
    if (delta === 0 && walk.repeats >= 1) continue
    const weight = (MOVE_WEIGHTS[Math.abs(delta)] ?? 0.3) * (walk.focus.has(pitch.midi) ? 2.2 : 1)
    moves.push([target, weight])
  }
  const target = moves.length === 0 ? walk.position : weighted(next, moves)
  walk.repeats = target === walk.position ? walk.repeats + 1 : 0
  walk.position = target
  const pitch = walk.pool[target]
  if (pitch === undefined) throw new Error("The pool is empty")
  return pitch
}

/** A third above within the pool, for two notes at once. */
const thirdAbove = (walk: Walker, pitch: Pitch.Pitch): Pitch.Pitch | undefined =>
  walk.pool.find((other) => other.step === pitch.step + 2) ?? walk.pool.find((other) => other.step === pitch.step + 4)

/** The pool note a hand should hold under a bar: the nearest of home, 4th, 5th. */
const droneFor = (walk: Walker, melody: ReadonlyArray<Pitch.Pitch>): Pitch.Pitch => {
  const home = walk.pool[walk.home]
  if (home === undefined) throw new Error("The pool is empty")
  const first = melody[0]
  if (first === undefined) return home
  // Prefer a bass note that makes a third, a fifth or an octave with the bar's
  // first melody note, so the two hands sound like they belong together.
  const consonant = walk.pool.filter((pitch) => [0, 3, 4, 7, 8, 9].includes((((first.midi - pitch.midi) % 12) + 12) % 12))
  const candidates = consonant.length > 0 ? consonant : [home]
  return candidates.reduce((best, pitch) =>
    Math.abs(pitch.midi - home.midi) < Math.abs(best.midi - home.midi) ? pitch : best
  )
}

/** Writes an exercise. */
export const generate = (spec: Spec, seed: number, title = "Exercise"): Score => {
  const next = random(seed)
  const bar = spec.beats * TICKS_PER_QUARTER
  const endings = spec.endings ?? DEFAULT_ENDINGS[spec.beats] ?? ["w"]
  const walks = {
    right: spec.right === undefined ? undefined : walker(spec.right),
    left: spec.left === undefined ? undefined : walker(spec.left)
  }
  const both = walks.right !== undefined && walks.left !== undefined
  const texture = both ? spec.texture ?? "alternate" : "alternate"
  const phrase = spec.phrase ?? 2
  const lines: Record<Hand, Array<Note>> = { right: [], left: [] }

  // With the melody passing between the hands, the right hand usually leads.
  let lead: Hand = walks.right === undefined ? "left" : walks.left === undefined ? "right" : next() < 0.7 ? "right" : "left"
  let lastRhythm = ""

  for (let index = 0; index < spec.bars; index++) {
    const last = index === spec.bars - 1
    if (both && texture === "alternate" && index > 0 && index % phrase === 0) {
      lead = lead === "right" ? "left" : "right"
    }
    const choices = last ? endings : spec.rhythms.filter((rhythm) => rhythm !== lastRhythm || spec.rhythms.length === 1)
    const rhythm = pick(next, choices)
    lastRhythm = rhythm
    const values = parseRhythm(rhythm)
    const melodyHand: Hand = texture === "alternate" ? lead : "right"
    const walk = walks[melodyHand]
    if (walk === undefined) throw new Error("No hand to play the melody")

    let tick = index * bar
    const melody: Array<Pitch.Pitch> = []
    values.forEach((value, position) => {
      const closing = last && position === values.length - 1
      if (value.rest) {
        lines[melodyHand].push({ pitches: [], start: tick, duration: value.ticks, finger: null })
      } else {
        let pitch: Pitch.Pitch
        if (closing) {
          walk.position = walk.home
          const home = walk.pool[walk.home]
          if (home === undefined) throw new Error("The pool is empty")
          pitch = home
        } else {
          pitch = step(next, walk, spec.maxLeap)
        }
        melody.push(pitch)
        const pitches = [pitch]
        if (
          spec.doubleStops !== undefined && value.ticks >= TICKS_PER_QUARTER * 2 && next() < spec.doubleStops
        ) {
          const upper = thirdAbove(walk, pitch)
          if (upper !== undefined) pitches.push(upper)
        }
        lines[melodyHand].push({ pitches, start: tick, duration: value.ticks, finger: null })
      }
      tick += value.ticks
    })

    if (both && texture === "alternate") {
      // The hand that is waiting shows a whole bar's rest.
      lines[melodyHand === "right" ? "left" : "right"].push({ pitches: [], start: index * bar, duration: bar, finger: null })
    }
    if (both && texture === "drone" && walks.left !== undefined) {
      const pitch = last ? walks.left.pool[walks.left.home] : droneFor(walks.left, melody)
      if (pitch !== undefined) {
        lines.left.push({ pitches: [pitch], start: index * bar, duration: bar, finger: null })
      }
    }
    if (both && texture === "parallel" && walks.left !== undefined && walks.right !== undefined) {
      // The left hand shadows the right, the same letter names lower down.
      const leftWalk = walks.left
      for (const note of lines.right.filter((note) => note.start >= index * bar)) {
        const pitches = note.pitches.flatMap((pitch) => {
          const below = leftWalk.pool.filter((other) => (pitch.step - other.step) % 7 === 0 && other.alter === pitch.alter)
          const nearest = below[below.length - 1]
          return nearest === undefined ? [] : [nearest]
        })
        lines.left.push({ pitches, start: note.start, duration: note.duration, finger: null })
      }
    }
  }

  // Print a fingering on each hand's first note: the finger that falls on it
  // when the thumb sits where the lesson puts it.
  for (const hand of ["right", "left"] as const) {
    const walk = walks[hand]
    const handSpec = spec[hand]
    const at = lines[hand].findIndex((note) => note.pitches.length > 0)
    const first = lines[hand][at]
    const firstPitch = first?.pitches[0]
    const lowest = walk?.pool[0]
    const highest = walk?.pool[walk.pool.length - 1]
    if (walk === undefined || handSpec === undefined || first === undefined || firstPitch === undefined) continue
    if (lowest === undefined || highest === undefined || highest.step - lowest.step > 4) continue
    const thumb = handSpec.thumb === undefined
      ? hand === "right" ? lowest.step : lowest.step + 4
      : Pitch.parse(handSpec.thumb).step
    const finger = hand === "right" ? firstPitch.step - thumb + 1 : thumb - firstPitch.step + 1
    if (finger >= 1 && finger <= 5 && first.pitches.length === 1) lines[hand][at] = { ...first, finger }
  }

  return {
    title,
    layout: walks.right === undefined ? "bass" : walks.left === undefined ? "treble" : "grand",
    beats: spec.beats,
    key: spec.key ?? 0,
    pickup: 0,
    bars: spec.bars,
    right: lines.right,
    left: lines.left
  }
}
