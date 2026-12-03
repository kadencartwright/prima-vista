/**
 * What the app remembers between visits: settings, and how each lesson went.
 * It lives in the browser's local storage, so it stays on the device.
 */
import { Schema } from "effect"
import * as Curriculum from "./Curriculum.ts"

export const Input = Schema.Literals(["microphone", "keyboard"])
export type Input = typeof Input.Type

export const Settings = Schema.Struct({
  /** How the app hears you: the microphone, or the keyboard on the screen. */
  input: Input,
  /** Whether the metronome clicks or only flashes. */
  click: Schema.Boolean,
  /** Print each note's letter under it. */
  names: Schema.Boolean,
  /** Count the right key in any octave as correct. */
  anyOctave: Schema.Boolean,
  /**
   * Milliseconds between a beat and when a note played on it is heard: the
   * speakers' delay, the microphone's, and the detector's. Learned from your
   * own playing, and subtracted before timing is marked.
   */
  delay: Schema.Number
})
export type Settings = typeof Settings.Type

export const LessonRecord = Schema.Struct({
  stars: Schema.Number,
  /** Best mark out of 100, playing in time. */
  best: Schema.Number,
  plays: Schema.Number,
  /** The tempo last used, so the lesson reopens at it. */
  tempo: Schema.NullOr(Schema.Number),
  /** The seed of the next exercise, so a drill carries on where it stopped. */
  seed: Schema.Number
})
export type LessonRecord = typeof LessonRecord.Type

export const Saved = Schema.Struct({
  settings: Settings,
  lessons: Schema.Record(Schema.String, LessonRecord)
})
export type Saved = typeof Saved.Type

export const defaultSettings: Settings = {
  input: "microphone",
  click: true,
  names: false,
  anyOctave: false,
  delay: 70
}

export const empty: Saved = { settings: defaultSettings, lessons: {} }

export const emptyRecord: LessonRecord = { stars: 0, best: 0, plays: 0, tempo: null, seed: 1 }

export const recordOf = (saved: Saved, lessonId: string): LessonRecord => saved.lessons[lessonId] ?? emptyRecord

export const updateRecord = (
  saved: Saved,
  lessonId: string,
  change: (record: LessonRecord) => LessonRecord
): Saved => ({ ...saved, lessons: { ...saved.lessons, [lessonId]: change(recordOf(saved, lessonId)) } })

/** Records an attempt: stars and the best mark only ever go up. */
export const recordAttempt = (
  saved: Saved,
  lessonId: string,
  attempt: { readonly stars: number; readonly score: number; readonly timed: boolean }
): Saved =>
  updateRecord(saved, lessonId, (record) => ({
    ...record,
    stars: Math.max(record.stars, attempt.stars),
    best: attempt.timed ? Math.max(record.best, attempt.score) : record.best,
    plays: record.plays + 1
  }))

/**
 * Moves the stored delay towards what an attempt measured. Half way each
 * time: one odd performance should not undo what many have agreed on.
 */
export const learnDelay = (settings: Settings, bias: number, hits: number): Settings =>
  hits < 6 || Math.abs(bias) < 0.015
    ? settings
    : { ...settings, delay: Math.round(Math.max(0, Math.min(350, settings.delay + bias * 500))) }

/** The first lesson without a star: where to carry on. */
export const nextUp = (saved: Saved): Curriculum.Lesson | undefined =>
  Curriculum.lessons.find((lesson) => recordOf(saved, lesson.id).stars === 0)

export const totalStars = (saved: Saved): number =>
  Curriculum.lessons.reduce((sum, lesson) => sum + recordOf(saved, lesson.id).stars, 0)
