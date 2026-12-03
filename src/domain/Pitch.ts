/**
 * Pitches as they are written: a staff position plus an alteration.
 *
 * `step` counts white keys from C0 (C4, middle C, is 28), which is also the
 * staff position: one step is a line to the next space. `alter` is -1 for a
 * flat, 0 for a natural and 1 for a sharp. `midi` is the key that sounds.
 */
import { Schema } from "effect"

export const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const
export type Letter = (typeof LETTERS)[number]

const SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const

export const Pitch = Schema.Struct({
  step: Schema.Number,
  alter: Schema.Number,
  midi: Schema.Number
})
export type Pitch = typeof Pitch.Type

export const MIDDLE_C = 60

const semitoneOf = (letterIndex: number): number => SEMITONES[letterIndex] ?? 0

/** The pitch at a staff position, with an alteration. */
export const fromStep = (step: number, alter = 0): Pitch => {
  const octave = Math.floor(step / 7)
  const letterIndex = step - octave * 7
  return { step, alter, midi: 12 * (octave + 1) + semitoneOf(letterIndex) + alter }
}

/** Parses scientific pitch notation: `C4`, `F#4`, `Bb3`. */
export const parse = (text: string): Pitch => {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(text)
  if (match === null) throw new Error(`Not a pitch: "${text}"`)
  const letterIndex = LETTERS.indexOf(match[1] as Letter)
  const alter = match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0
  return fromStep(Number(match[3]) * 7 + letterIndex, alter)
}

export const letterOf = (pitch: Pitch): Letter => LETTERS[((pitch.step % 7) + 7) % 7] ?? "C"

export const octaveOf = (pitch: Pitch): number => Math.floor(pitch.step / 7)

const ACCIDENTAL_SIGNS: Record<string, string> = { "-1": "♭", "0": "", "1": "♯" }

/** `F♯4`: the name a musician would say, with the octave. */
export const format = (pitch: Pitch): string =>
  `${letterOf(pitch)}${ACCIDENTAL_SIGNS[String(pitch.alter)] ?? ""}${octaveOf(pitch)}`

/** `F♯`: the name without the octave. */
export const formatName = (pitch: Pitch): string => `${letterOf(pitch)}${ACCIDENTAL_SIGNS[String(pitch.alter)] ?? ""}`

const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"] as const

/**
 * Names a key that was heard, where there is no spelling to go by. Flat keys
 * name the black keys as flats.
 */
export const nameOfMidi = (midi: number, keyFifths = 0): string => {
  const names = keyFifths < 0 ? FLAT_NAMES : SHARP_NAMES
  const name = names[((midi % 12) + 12) % 12] ?? "C"
  return `${name}${Math.floor(midi / 12) - 1}`
}

// Each of the twelve keys as a letter and an alteration, spelled with sharps
// and with flats.
const SHARP_SPELLING = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]]
const FLAT_SPELLING = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]]

/** Writes a key that was heard as a pitch: black keys are flats in flat keys. */
export const spell = (midi: number, keyFifths = 0): Pitch => {
  const spelling = (keyFifths < 0 ? FLAT_SPELLING : SHARP_SPELLING)[((midi % 12) + 12) % 12] ?? [0, 0]
  return { step: (Math.floor(midi / 12) - 1) * 7 + (spelling[0] ?? 0), alter: spelling[1] ?? 0, midi }
}

export const frequencyOfMidi = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

/** The nearest key to a frequency, and how far off it is in cents. */
export const midiOfFrequency = (hz: number): { readonly midi: number; readonly cents: number } => {
  const exact = 69 + 12 * Math.log2(hz / 440)
  const midi = Math.round(exact)
  return { midi, cents: (exact - midi) * 100 }
}

export const isBlackKey = (midi: number): boolean => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12)

// The order sharps and flats join a key signature, as letter indexes.
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6] as const
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3] as const

/**
 * What a key signature does to each letter: `keyAlterations(1)` sharpens F.
 * `fifths` is the number of sharps, or minus the number of flats.
 */
export const keyAlterations = (fifths: number): ReadonlyArray<number> => {
  const alterations = [0, 0, 0, 0, 0, 0, 0]
  const order = fifths >= 0 ? SHARP_ORDER : FLAT_ORDER
  for (let i = 0; i < Math.abs(fifths); i++) {
    const letterIndex = order[i]
    if (letterIndex !== undefined) alterations[letterIndex] = fifths > 0 ? 1 : -1
  }
  return alterations
}

/** The letter indexes a key signature alters, in the order they are written. */
export const keySignatureLetters = (fifths: number): ReadonlyArray<number> =>
  (fifths >= 0 ? SHARP_ORDER : FLAT_ORDER).slice(0, Math.abs(fifths))

const KEY_NAMES: Record<string, string> = {
  "-3": "E♭ major",
  "-2": "B♭ major",
  "-1": "F major",
  "0": "C major",
  "1": "G major",
  "2": "D major",
  "3": "A major"
}

export const keyName = (fifths: number): string => KEY_NAMES[String(fifths)] ?? "C major"
