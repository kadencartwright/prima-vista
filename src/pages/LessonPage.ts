/**
 * A lesson: what is new, an exercise to read, and a way to play it and have
 * it marked.
 *
 * The session is driven by two Subscriptions. While the page is waiting for a
 * note, the microphone is open; while a timed run is on, the metronome runs.
 * Leaving the page, stopping, or finishing ends the Subscription, which
 * closes the microphone and stops the clicks.
 */
import { Effect, Layer, Schema, Stream } from "effect"
import { Command, Component, Head, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { AudioEngine, type Engine, Level, MicProblem, Strike, Tone } from "#audio/AudioEngine"
import { Keyboard } from "#components/Keyboard"
import { engrave, Sheet, type SheetSize } from "#components/Sheet"
import * as Curriculum from "#domain/Curriculum"
import * as Grading from "#domain/Grading"
import * as Pitch from "#domain/Pitch"
import * as Saved from "#domain/Saved"
import * as Score from "#domain/Score"
import { positionOf } from "#engraving/layout"
import { AppRoute } from "../routes.ts"

export const MIN_TEMPO = 40
export const MAX_TEMPO = 160

const Source = Schema.Literals(["microphone", "keyboard"])

export const LessonMessage = UiSchema.TaggedEnum({
  ClickedStart: {},
  ClickedStop: {},
  ClickedListen: {},
  ClickedNewExercise: {},
  ChoseMode: { mode: Grading.PracticeMode },
  ChangedTempo: { bpm: Schema.Number },
  ChoseInput: { input: Saved.Input },
  ToggledClick: {},
  ToggledNames: {},
  OpenedMicrophone: {},
  FailedMicrophone: { problem: MicProblem },
  HeardStrike: { strike: Strike, source: Source },
  MeasuredLevel: { level: Level },
  Ticked: { origin: Schema.Number, now: Schema.Number },
  PressedKey: { midi: Schema.Number },
  ChangedWide: { matches: Schema.Boolean },
  ChangedMedium: { matches: Schema.Boolean }
})
type LessonMessage = typeof LessonMessage.Type

export const LessonEvents = UiSchema.TaggedEnum({
  /** An attempt was played to the end. */
  Finished: {
    lessonId: Schema.String,
    stars: Schema.Number,
    score: Schema.Number,
    timed: Schema.Boolean,
    /** How late the right notes were on the whole, in seconds, when the microphone heard them. */
    bias: Schema.NullOr(Schema.Number),
    hits: Schema.Number
  },
  ChangedSettings: { settings: Saved.Settings },
  /** The exercise or tempo to come back to. */
  ChangedLesson: { lessonId: Schema.String, seed: Schema.Number, tempo: Schema.Number }
})

/** Plays a key of the on-screen keyboard and reports it as a strike. */
export class StrikeKey extends Command.Service<StrikeKey>()("lesson/StrikeKey", {
  args: { midi: Schema.Number },
  success: LessonMessage
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const audio = yield* AudioEngine
    return ({ midi }) =>
      Effect.gen(function*() {
        const time = yield* audio.now
        yield* audio.play([{ midi, delay: 0, duration: 0.5 }])
        return LessonMessage.HeardStrike({ strike: { midi, time }, source: "keyboard" })
      })
  }))
}

/** Plays the exercise on the built-in piano. */
export class PlayTones extends Command.Service<PlayTones>()("lesson/PlayTones", {
  args: { tones: Schema.Array(Tone), at: Schema.Number }
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const audio = yield* AudioEngine
    return ({ tones, at }) => audio.play(tones, at)
  }))
}

export class Hush extends Command.Service<Hush>()("lesson/Hush", {}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const audio = yield* AudioEngine
    return () => audio.hush
  }))
}

const Phase = Schema.Literals([
  /** Nothing is happening. */
  "idle",
  /** The built-in piano is playing the exercise. */
  "demo",
  /** Waiting for the microphone to open. */
  "opening",
  /** The player is playing. */
  "playing",
  /** The attempt has been marked. */
  "done"
])

const LessonModel = Schema.Struct({
  /** Which exercise of a drill is showing. */
  seed: Schema.Number,
  mode: Grading.PracticeMode,
  bpm: Schema.Number,
  phase: Phase,
  /** Counts runs, so each one opens the microphone and metronome afresh. */
  run: Schema.Number,
  /** The audio-clock time of the first barline, once the metronome has started. */
  origin: Schema.NullOr(Schema.Number),
  /** The audio clock, as last reported. */
  now: Schema.Number,
  heard: Schema.Array(Strike),
  marks: Schema.Record(Schema.String, Grading.Mark),
  problem: Schema.NullOr(MicProblem),
  level: Schema.NullOr(Level),
  summary: Schema.NullOr(Grading.Summary),
  stars: Schema.Number,
  wide: Schema.Boolean,
  medium: Schema.Boolean
})
type LessonModel = typeof LessonModel.Type

const LessonProps = Schema.Struct({
  lessonId: Schema.String,
  settings: Saved.Settings,
  record: Saved.LessonRecord
})
type LessonProps = typeof LessonProps.Type

const exercises = new Map<string, Score.Score>()

/** The exercise for a lesson and seed. Kept, so the same one is the same object. */
export const exerciseOf = (lessonId: string, seed: number): Score.Score | undefined => {
  const lesson = Curriculum.findLesson(lessonId)
  if (lesson === undefined) return undefined
  const key = `${lessonId}:${lesson.piece === null ? seed : 0}`
  const known = exercises.get(key)
  if (known !== undefined) return known
  const score = Curriculum.exerciseFor(lesson, seed)
  exercises.set(key, score)
  return score
}

const figures = new Map<string, Score.Score>()

/** The lesson's new notes as a row of whole notes, for the picture beside the text. */
const figureOf = (lesson: Curriculum.Lesson): Score.Score | undefined => {
  if (lesson.notes.length === 0) return undefined
  const known = figures.get(lesson.id)
  if (known !== undefined) return known
  const line = lesson.notes.map((name) => `${name}:w`).join(" ")
  const bass = lesson.notes.some((name) => Pitch.parse(name).midi < Pitch.MIDDLE_C)
  const score = Score.make({ title: "New notes", beats: 4 * lesson.notes.length, ...(bass ? { left: line } : { right: line }) })
  figures.set(lesson.id, score)
  return score
}

/** Beats the metronome counts before the first barline, a pickup bar included. */
const countInOf = (score: Score.Score): number => (score.pickup > 0 ? 2 : 1) * score.beats

const sizeOf = (model: Pick<LessonModel, "wide" | "medium">): SheetSize =>
  model.wide ? "wide" : model.medium ? "medium" : "narrow"

const marksRecord = (marks: Grading.Marks): Record<string, Grading.Mark> => Object.fromEntries(marks.byTarget)

const sameMarks = (a: Readonly<Record<string, Grading.Mark>>, b: Readonly<Record<string, Grading.Mark>>): boolean => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => {
    const x = a[key]
    const y = b[key]
    return x !== undefined && y !== undefined && x.kind === y.kind && x.played === y.played
  })
}

/** When a timed run is over: the last bar has been played out. */
const endOf = (score: Score.Score, origin: number, bpm: number): number => {
  const all = Score.onsets(score)
  const last = all[all.length - 1]?.tick ?? 0
  return origin + Math.max(Score.secondsAt(last, bpm) + 0.7, Score.secondsAt(Score.endTick(score), bpm))
}

const tonesOf = (score: Score.Score, bpm: number): ReadonlyArray<Tone> =>
  [...score.right, ...score.left].flatMap((note) =>
    note.pitches.map((pitch) => ({
      midi: pitch.midi,
      delay: Score.secondsAt(note.start, bpm),
      duration: Score.secondsAt(note.duration, bpm) * 0.92
    }))
  )

/**
 * The keys the microphone is told to listen for, as text: every key of a
 * score where notes sound together, and nothing for a single line, which the
 * pitch detector follows by itself. On-screen keys need no listening.
 */
const watchOf = (score: Score.Score, input: Saved.Input): string =>
  input === "microphone" && Score.isPolyphonic(score)
    ? [...new Set(Score.onsets(score).flatMap((onset) => onset.targets.map((target) => target.midi)))]
      .sort((a, b) => a - b).join(" ")
    : ""

const startingMarks = (score: Score.Score, mode: Grading.PracticeMode): Record<string, Grading.Mark> =>
  mode === "step" ? marksRecord(Grading.markStep(score, []).marks) : {}

const audioStream = <A>(pick: (audio: Engine) => Stream.Stream<A>) =>
  Stream.unwrap(Effect.map(Effect.service(AudioEngine), pick))

const microphone = (watch: ReadonlyArray<number>) => audioStream((audio) =>
  audio.listen(watch).pipe(
    Stream.map((event): LessonMessage =>
      event._tag === "Ready"
        ? LessonMessage.OpenedMicrophone()
        : event._tag === "Strike"
        ? LessonMessage.HeardStrike({ strike: event.strike, source: "microphone" })
        : LessonMessage.MeasuredLevel({ level: event.level })
    ),
    Stream.catch((error) => Stream.make(LessonMessage.FailedMicrophone({ problem: error.problem })))
  )
)

const PROBLEMS: Record<MicProblem, string> = {
  denied:
    "The browser was not allowed to use the microphone. Allow it in the address bar and try again, or play on the on-screen keys.",
  missing: "No microphone was found. Plug one in, or play on the on-screen keys.",
  unsupported: "This browser cannot open the microphone here. The page has to be loaded over https.",
  failed: "The microphone could not be opened. Close other apps that may be using it and try again."
}

const starsText = (stars: number): string => "★".repeat(stars) + "☆".repeat(3 - stars)

const verdict = (summary: Grading.Summary, mode: Grading.PracticeMode): string => {
  if (summary.score >= 95) return mode === "step" ? "Every note, first time." : "Clean and in time."
  if (mode === "step") {
    return summary.score >= 80 ? "Nearly all first time." : "Take it again, a little slower in your head."
  }
  const offBeat = summary.early + summary.late
  if (summary.missed + summary.wrong > offBeat) {
    return summary.missed > summary.wrong
      ? "Some notes went by. A slower tempo will give you time to find them."
      : "The rhythm held; a few notes were not the ones written."
  }
  if (offBeat > 0) {
    return summary.late >= summary.early
      ? "The notes were right but tended to arrive late. Look ahead to the next note while you play this one."
      : "The notes were right but tended to come early. Let the click lead."
  }
  return "Good. Try it again for a cleaner run."
}

export const LessonPageNoDeps = Html.component({
  name: "LessonPage",
  props: LessonProps,
  model: LessonModel,
  message: LessonMessage,
  events: LessonEvents,
  // A run in flight cannot be picked up again after Back: come back idle.
  restore: (model) => ({ ...model, phase: "idle" as const, origin: null, heard: [], marks: {}, level: null })
}).make({
  init: ($) => {
    const lesson = Curriculum.findLesson($.props.lessonId)
    return {
      seed: $.props.record.seed,
      // A new lesson starts with finding the notes; after that, in time.
      mode: $.props.record.stars === 0 ? "step" as const : "tempo" as const,
      bpm: $.props.record.tempo ?? lesson?.tempo ?? 66,
      phase: "idle" as const,
      run: 0,
      origin: null,
      now: 0,
      heard: [],
      marks: {},
      problem: null,
      level: null,
      summary: null,
      stars: 0,
      wide: true,
      medium: true
    }
  },
  update: ($, message) => {
    const { model, props } = $
    const score = exerciseOf(props.lessonId, model.seed)
    const lesson = Curriculum.findLesson(props.lessonId)
    if (score === undefined || lesson === undefined) return $.model

    const reset = {
      origin: null,
      heard: [],
      level: null,
      summary: null,
      problem: null,
      stars: 0
    } as const

    /** Marks the attempt and reports it. */
    const finish = (heard: ReadonlyArray<Strike>, marks: Grading.Marks, viaMicrophone: boolean) => {
      const summary = Grading.summarize(marks)
      const stars = Grading.starsFor(summary, { mode: model.mode, bpm: model.bpm, targetBpm: lesson.tempo })
      const hits = summary.good + summary.early + summary.late
      return $.evolve({ phase: "done", heard: [...heard], marks: marksRecord(marks), summary, stars, level: null })
        .emit(LessonEvents.Finished({
          lessonId: props.lessonId,
          stars,
          score: summary.score,
          timed: model.mode === "tempo",
          bias: model.mode === "tempo" && viaMicrophone ? summary.bias : null,
          hits
        }))
    }

    return LessonMessage.match(message, {
      ClickedStart: () =>
        $.evolve({
          ...reset,
          marks: startingMarks(score, model.mode),
          run: model.run + 1,
          // The count-in must not start until the microphone is listening.
          phase: props.settings.input === "microphone" ? "opening" : "playing"
        }).run(Hush.make()),
      ClickedStop: () => $.evolve({ ...reset, marks: {}, phase: "idle" }).run(Hush.make()),
      ClickedListen: () => $.evolve({ ...reset, marks: {}, phase: "demo", run: model.run + 1 }).run(Hush.make()),
      ClickedNewExercise: () =>
        $.evolve({ ...reset, marks: {}, phase: "idle", seed: model.seed + 1 })
          .run(Hush.make())
          .emit(LessonEvents.ChangedLesson({ lessonId: props.lessonId, seed: model.seed + 1, tempo: model.bpm })),
      ChoseMode: ({ mode }) => $.evolve({ ...reset, marks: {}, phase: "idle", mode }).run(Hush.make()),
      ChangedTempo: ({ bpm }) => {
        const clamped = Math.round(Math.max(MIN_TEMPO, Math.min(MAX_TEMPO, bpm)))
        // Changing the tempo mid-run would move every beat: stop first.
        return model.phase === "idle" || model.phase === "done"
          ? $.evolve({ bpm: clamped })
            .emit(LessonEvents.ChangedLesson({ lessonId: props.lessonId, seed: model.seed, tempo: clamped }))
          : $.model
      },
      ChoseInput: ({ input }) =>
        $.evolve({ ...reset, marks: {}, phase: "idle" })
          .run(Hush.make())
          .emit(LessonEvents.ChangedSettings({ settings: { ...props.settings, input } })),
      ToggledClick: () =>
        $.emit(LessonEvents.ChangedSettings({ settings: { ...props.settings, click: !props.settings.click } })),
      ToggledNames: () =>
        $.emit(LessonEvents.ChangedSettings({ settings: { ...props.settings, names: !props.settings.names } })),
      OpenedMicrophone: () => model.phase === "opening" ? $.evolve({ phase: "playing" }) : $.model,
      FailedMicrophone: ({ problem }) => $.evolve({ ...reset, marks: {}, phase: "idle", problem }),
      MeasuredLevel: ({ level }) => model.phase === "playing" ? $.evolve({ level }) : $.model,
      PressedKey: ({ midi }) => $.run(StrikeKey.make({ midi })),
      ChangedWide: ({ matches }) => $.evolve({ wide: matches }),
      ChangedMedium: ({ matches }) => $.evolve({ medium: matches }),

      HeardStrike: ({ strike, source }) => {
        if (model.phase !== "playing" || source !== props.settings.input) return $.model
        // What the microphone hears is late by a steady amount: take it off.
        const time = source === "microphone" ? strike.time - props.settings.delay / 1000 : strike.time
        const heard = [...model.heard, { midi: strike.midi, time }]
        const options = { anyOctave: props.settings.anyOctave, lenient: watchOf(score, source) !== "" }
        if (model.mode === "step") {
          const state = Grading.markStep(score, heard, options)
          return state.marks.complete
            ? finish(heard, state.marks, source === "microphone")
            : $.evolve({ heard, marks: marksRecord(state.marks) })
        }
        if (model.origin === null) return $.evolve({ heard })
        const marks = Grading.markTimed(score, heard, {
          ...options,
          bpm: model.bpm,
          origin: model.origin,
          now: Math.max(model.now, time)
        })
        return $.evolve({ heard, marks: marksRecord(marks) })
      },

      Ticked: ({ origin, now }) => {
        if (model.phase === "demo") {
          if (model.origin === null) {
            return $.evolve({ origin, now }).run(PlayTones.make({ tones: tonesOf(score, model.bpm), at: origin }))
          }
          return now >= endOf(score, origin, model.bpm) ? $.evolve({ ...reset, phase: "idle", now }) : $.evolve({ now })
        }
        if (model.phase !== "playing" || model.mode !== "tempo") return $.model
        const marks = Grading.markTimed(score, model.heard, {
          anyOctave: props.settings.anyOctave,
          lenient: watchOf(score, props.settings.input) !== "",
          bpm: model.bpm,
          origin,
          now
        })
        if (now >= endOf(score, origin, model.bpm)) {
          return finish(model.heard, marks, props.settings.input === "microphone")
        }
        const record = marksRecord(marks)
        // Keep the same object while nothing has changed, so the sheet is not redrawn.
        return $.evolve({ origin, now, marks: sameMarks(record, model.marks) ? model.marks : record })
      }
    })
  },
  subscriptions: ({ model, props }) => {
    const score = exerciseOf(props.lessonId, model.seed)
    const listening = (model.phase === "opening" || model.phase === "playing") &&
      props.settings.input === "microphone"
    const ticking = score !== undefined &&
      (model.phase === "demo" || (model.phase === "playing" && model.mode === "tempo"))
    return [
      HtmlSubscription.onMediaQuery("(min-width: 60rem)", (matches) => LessonMessage.ChangedWide({ matches })),
      HtmlSubscription.onMediaQuery("(min-width: 38rem)", (matches) => LessonMessage.ChangedMedium({ matches })),
      listening && score !== undefined && Subscription.make(
        "microphone",
        [model.run, watchOf(score, "microphone")],
        ([, watch]) => microphone(watch === "" ? [] : watch.split(" ").map(Number))
      ),
      ticking && score !== undefined && Subscription.make(
        "metronome",
        [model.run, model.bpm, score.beats, countInOf(score), props.settings.click],
        ([, bpm, beats, countIn, sound]) =>
          audioStream((audio) => audio.metronome({ bpm, beats, countIn, sound })).pipe(
            Stream.map(({ origin, now }) => LessonMessage.Ticked({ origin, now }))
          )
      )
    ]
  },
  head: ({ props }) => [Head.title(Curriculum.findLesson(props.lessonId)?.title ?? "Lesson")],
  view: (h, model) => {
    const { lessonId, settings, record } = h.props
    const lesson = Curriculum.findLesson(lessonId)
    const score = exerciseOf(lessonId, model.seed)
    if (lesson === undefined || score === undefined) {
      return h.section.class("empty").children(
        h.h1("No such lesson"),
        h.p(h.a.attr("href", AppRoute.Course.href()).children("Back to the course"))
      )
    }
    const unit = Curriculum.unitOf(lessonId)
    const next = Curriculum.nextLesson(lessonId)
    const figure = figureOf(lesson)
    const size = sizeOf(model)
    const busy = model.phase === "opening" || model.phase === "playing" || model.phase === "demo"
    const timed = model.phase === "demo" || (model.phase === "playing" && model.mode === "tempo")
    const beat = 60 / model.bpm
    const range = Score.range(score)

    // Where the music is, in beats from the first barline (negative in the count-in).
    const beatsIn = model.origin === null ? null : (model.now - model.origin) / beat
    const engraving = engrave(score, size)
    const cursor = timed && beatsIn !== null
      ? positionOf(engraving, score, beatsIn * Score.TICKS_PER_QUARTER)
      : null
    const cursorSystem = cursor === null ? undefined : engraving.systems[cursor.system]
    const pickupBeats = score.pickup / Score.TICKS_PER_QUARTER
    const countingIn = timed && (beatsIn === null || beatsIn < -pickupBeats - 0.05)
    const lamp = beatsIn === null ? -1 : ((Math.floor(beatsIn + 0.02) % score.beats) + score.beats) % score.beats

    // In "note by note", light the key being waited for once it has been missed.
    const position = model.phase === "playing" && model.mode === "step"
      ? Grading.markStep(score, model.heard, {
        anyOctave: settings.anyOctave,
        lenient: watchOf(score, settings.input) !== ""
      })
      : null
    const lit = new Map<number, string>()
    if (position !== null && settings.input === "keyboard") {
      const waiting = Score.onsets(score)[position.position]
      for (const target of waiting?.targets ?? []) lit.set(target.midi, "wanted")
    }

    const status = model.phase === "opening"
      ? "Opening the microphone…"
      : model.phase === "demo"
      ? countingIn ? "Listen: counting in…" : "Listen and follow the cursor."
      : model.phase === "playing"
      ? model.mode === "step"
        ? "Play each note as it lights up. Take your time."
        : countingIn
        ? `Counting in: ${lamp + 1}`
        : "Play."
      : model.phase === "done"
      ? ""
      : model.mode === "step"
      ? "Note by note: no beat, the page waits for you."
      : `In time: one bar of clicks, then play at ${model.bpm} beats a minute.`

    return h.article.class("lesson").children(
      h.header.class("lesson-head").children(
        h.p.class("crumb").children(
          h.a.attr("href", AppRoute.Course.href()).children("Course"),
          unit !== undefined && ` · ${unit.title}`
        ),
        h.h1(lesson.title),
        record.stars > 0 && h.p.class("stars").attr("aria-label", `${record.stars} of 3 stars`).children(
          starsText(record.stars)
        )
      ),

      lesson.teach.length > 0 && h.section.class("teach").attr("aria-label", "What is new").children(
        h.div.class("teach-text").children(lesson.teach.map((paragraph, i) => h.p.key(String(i)).children(paragraph))),
        figure !== undefined && h.figure.class("teach-figure").children(
          Sheet(h, {
            key: "figure",
            props: { score: figure, marks: {}, size: "narrow", names: true, figure: true }
          }),
          Keyboard(h, {
            low: Math.min(...lesson.notes.map((name) => Pitch.parse(name).midi)),
            high: Math.max(...lesson.notes.map((name) => Pitch.parse(name).midi)),
            lit: new Map(lesson.notes.map((name) => [Pitch.parse(name).midi, "shown"])),
            labels: true
          })
        )
      ),

      h.section.class("practice").attr("aria-label", "Practice").children(
        h.div.class("controls").children(
          h.div.class("segmented").attrs({ role: "group", "aria-label": "How to practise" }).children(
            h.button.attrs({ type: "button", "aria-pressed": `${model.mode === "step"}` })
              .on("click", LessonMessage.ChoseMode({ mode: "step" })).children("Note by note"),
            h.button.attrs({ type: "button", "aria-pressed": `${model.mode === "tempo"}` })
              .on("click", LessonMessage.ChoseMode({ mode: "tempo" })).children("In time")
          ),
          h.div.class("tempo", model.mode === "step" && "muted").children(
            h.button.class("round").attrs({ type: "button", "aria-label": "Slower" }).disabled(busy)
              .on("click", LessonMessage.ChangedTempo({ bpm: model.bpm - 4 })).children("−"),
            h.label.class("tempo-value").children(
              h.span.class("tempo-number").children(String(model.bpm)),
              h.span.class("tempo-unit").children("beats a minute"),
              h.input.class("tempo-slider").attrs({
                type: "range",
                min: String(MIN_TEMPO),
                max: String(MAX_TEMPO),
                step: "2",
                "aria-label": "Tempo"
              }).disabled(busy).value(String(model.bpm))
                .on("input", ({ value }) => LessonMessage.ChangedTempo({ bpm: Number(value) }))
            ),
            h.button.class("round").attrs({ type: "button", "aria-label": "Faster" }).disabled(busy)
              .on("click", LessonMessage.ChangedTempo({ bpm: model.bpm + 4 })).children("+"),
            model.bpm !== lesson.tempo && h.button.class("link").attr("type", "button").disabled(busy)
              .on("click", LessonMessage.ChangedTempo({ bpm: lesson.tempo }))
              .children(`Lesson tempo: ${lesson.tempo}`)
          ),
          h.div.class("switches").children(
            h.div.class("segmented").attrs({ role: "group", "aria-label": "How the app hears you" }).children(
              h.button.attrs({ type: "button", "aria-pressed": `${settings.input === "microphone"}` })
                .on("click", LessonMessage.ChoseInput({ input: "microphone" })).children("Microphone"),
              h.button.attrs({ type: "button", "aria-pressed": `${settings.input === "keyboard"}` })
                .on("click", LessonMessage.ChoseInput({ input: "keyboard" })).children("On-screen keys")
            ),
            h.button.class("toggle").attrs({ type: "button", "aria-pressed": `${settings.click}` })
              .on("click", LessonMessage.ToggledClick()).children("Click"),
            h.button.class("toggle").attrs({ type: "button", "aria-pressed": `${settings.names}` })
              .on("click", LessonMessage.ToggledNames()).children("Note names")
          )
        ),

        h.div.class("stage", model.phase).children(
          h.div.class("stage-head").children(
            h.h2(score.title === lesson.title ? (lesson.piece === null ? `Exercise ${model.seed}` : "The piece") : score.title),
            h.div.class("lamps", !timed && "off").attr("aria-hidden", "true").children(
              Array.from({ length: score.beats }, (_, i) =>
                h.span.key(String(i)).class("lamp", timed && lamp === i && "on", i === 0 && "first"))
            )
          ),
          h.div.class("page").children(
            Sheet(h, {
              key: "sheet",
              props: { score, marks: model.marks, size, names: settings.names, figure: false }
            }),
            cursor !== null && cursorSystem !== undefined && h.div.class("cursor").attr("aria-hidden", "true").style({
              left: `${(cursor.x / engraving.width) * 100}%`,
              top: `${(cursorSystem.top / engraving.height) * 100}%`,
              height: `${((cursorSystem.bottom - cursorSystem.top) / engraving.height) * 100}%`
            })
          )
        ),

        model.problem !== null && h.p.class("problem").attr("role", "alert").children(PROBLEMS[model.problem]),

        watchOf(score, settings.input) !== "" && h.p.class("hint").children(
          "Hands together: the microphone listens for the notes on the page. It can tell you which of them it did ",
          "not hear, but not which wrong key you played instead."
        ),

        h.div.class("transport").children(
          busy
            ? h.button.class("primary", "stop").attr("type", "button").on("click", LessonMessage.ClickedStop())
              .children("Stop")
            : h.button.class("primary").attr("type", "button").on("click", LessonMessage.ClickedStart())
              .children(model.phase === "done" ? "Play it again" : "Start"),
          h.button.attr("type", "button").disabled(busy).on("click", LessonMessage.ClickedListen())
            .children("Hear it first"),
          lesson.piece === null && h.button.attr("type", "button").disabled(busy)
            .on("click", LessonMessage.ClickedNewExercise()).children("New exercise"),
          h.p.class("status").attr("role", "status").children(status),
          model.phase === "playing" && settings.input === "microphone" && h.div.class("meter").children(
            h.span.class("meter-bar").attr("aria-hidden", "true").children(
              h.span.class("meter-fill").style({ width: `${Math.round((model.level?.level ?? 0) * 100)}%` })
            ),
            h.span.class("meter-note").children(
              model.level?.midi === null || model.level === null || model.level.midi === undefined
                ? "listening"
                : `hearing ${Pitch.nameOfMidi(model.level.midi, score.key)}`
            )
          )
        ),

        model.phase === "done" && model.summary !== null && h.section.class("result").attr("aria-label", "Result")
          .children(
            h.div.class("result-score").children(
              h.span.class("result-number").children(`${model.summary.score}`),
              h.span.class("result-of").children("out of 100"),
              h.span.class("result-stars").attr("aria-label", `${model.stars} of 3 stars`).children(
                starsText(model.stars)
              )
            ),
            h.div.class("result-detail").children(
              h.p.class("verdict").children(verdict(model.summary, model.mode)),
              h.ul.class("tally").children(
                model.mode === "tempo"
                  ? [
                    h.li.key("good").class("good").children(`${model.summary.good} on the beat`),
                    h.li.key("early").class("early").children(`${model.summary.early} early`),
                    h.li.key("late").class("late").children(`${model.summary.late} late`),
                    h.li.key("wrong").class("wrong").children(`${model.summary.wrong} wrong`),
                    h.li.key("missed").class("missed").children(`${model.summary.missed} missed`)
                  ]
                  : [
                    h.li.key("good").class("good").children(`${model.summary.good} first time`),
                    h.li.key("retried").class("retried").children(`${model.summary.retried} after a wrong note`)
                  ]
              ),
              model.mode === "step" && h.p.class("hint").children(
                "Note by note earns one star. Switch to In time for the other two."
              ),
              model.mode === "tempo" && model.stars === 2 && model.summary.score >= 95 && model.bpm < lesson.tempo &&
                h.p.class("hint").children(`The third star is at the lesson's tempo, ${lesson.tempo}.`)
            ),
            h.div.class("result-next").children(
              lesson.piece === null && h.button.attr("type", "button").on("click", LessonMessage.ClickedNewExercise())
                .children("New exercise"),
              next !== undefined && h.a.class("button").attr("href", AppRoute.Lesson.href({ params: { id: next.id } }))
                .children(`Next: ${next.title}`)
            )
          ),

        settings.input === "keyboard" && Keyboard(h, {
          low: Math.min(range.low, 60),
          high: Math.max(range.high, 71),
          lit,
          labels: true,
          onPress: (midi) => LessonMessage.PressedKey({ midi })
        })
      )
    )
  }
})

export const LessonPage = LessonPageNoDeps.pipe(
  Component.provide(Layer.mergeAll(StrikeKey.layer, PlayTones.layer, Hush.layer))
)
