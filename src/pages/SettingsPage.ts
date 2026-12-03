/**
 * Settings, and a microphone check: play a note and see what the app hears.
 */
import { Effect, Schema, Stream } from "effect"
import { Head, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { AudioEngine, Level, MicProblem } from "#audio/AudioEngine"
import * as Pitch from "#domain/Pitch"
import * as Saved from "#domain/Saved"

export const SettingsMessage = UiSchema.TaggedEnum({
  ChoseInput: { input: Saved.Input },
  ToggledClick: {},
  ToggledNames: {},
  ToggledAnyOctave: {},
  ChangedDelay: { delay: Schema.Number },
  ClickedTest: {},
  OpenedMicrophone: {},
  FailedMicrophone: { problem: MicProblem },
  MeasuredLevel: { level: Level },
  ClickedErase: {},
  ClickedConfirmErase: {},
  ClickedKeep: {}
})
type SettingsMessage = typeof SettingsMessage.Type

export const SettingsEvents = UiSchema.TaggedEnum({
  ChangedSettings: { settings: Saved.Settings },
  ErasedProgress: {}
})

const microphone = Stream.unwrap(Effect.map(Effect.service(AudioEngine), (audio) =>
  audio.listen([]).pipe(
    Stream.filter((event) => event._tag !== "Strike"),
    Stream.map((event): SettingsMessage =>
      event._tag === "Level"
        ? SettingsMessage.MeasuredLevel({ level: event.level })
        : SettingsMessage.OpenedMicrophone()
    ),
    Stream.catch((error) => Stream.make(SettingsMessage.FailedMicrophone({ problem: error.problem })))
  )))

const PROBLEMS: Record<MicProblem, string> = {
  denied: "The browser was not allowed to use the microphone. Allow it in the address bar and try again.",
  missing: "No microphone was found.",
  unsupported: "This browser cannot open the microphone here. The page has to be loaded over https.",
  failed: "The microphone could not be opened. Close other apps that may be using it and try again."
}

const tuning = (level: Level): string => {
  if (level.midi === null) return "Play a note."
  const cents = Math.round(level.cents)
  const name = Pitch.nameOfMidi(level.midi)
  return Math.abs(cents) <= 8 ? `${name}, in tune` : `${name}, ${Math.abs(cents)} cents ${cents > 0 ? "sharp" : "flat"}`
}

export const SettingsPage = Html.component({
  name: "SettingsPage",
  props: Schema.Struct({ settings: Saved.Settings }),
  model: Schema.Struct({
    testing: Schema.Boolean,
    open: Schema.Boolean,
    run: Schema.Number,
    level: Schema.NullOr(Level),
    problem: Schema.NullOr(MicProblem),
    erasing: Schema.Boolean
  }),
  message: SettingsMessage,
  events: SettingsEvents,
  restore: (model) => ({ ...model, testing: false, open: false, level: null, erasing: false })
}).make({
  init: () => ({ testing: false, open: false, run: 0, level: null, problem: null, erasing: false }),
  update: ($, message) => {
    const change = (settings: Partial<Saved.Settings>) =>
      $.emit(SettingsEvents.ChangedSettings({ settings: { ...$.props.settings, ...settings } }))
    return SettingsMessage.match(message, {
      ChoseInput: ({ input }) => change({ input }),
      ToggledClick: () => change({ click: !$.props.settings.click }),
      ToggledNames: () => change({ names: !$.props.settings.names }),
      ToggledAnyOctave: () => change({ anyOctave: !$.props.settings.anyOctave }),
      ChangedDelay: ({ delay }) => change({ delay: Math.round(Math.max(0, Math.min(350, delay))) }),
      ClickedTest: () =>
        $.evolve({ testing: !$.model.testing, open: false, run: $.model.run + 1, level: null, problem: null }),
      OpenedMicrophone: () => $.evolve({ open: true }),
      FailedMicrophone: ({ problem }) => $.evolve({ testing: false, open: false, problem }),
      MeasuredLevel: ({ level }) => $.evolve({ level }),
      ClickedErase: () => $.evolve({ erasing: true }),
      ClickedKeep: () => $.evolve({ erasing: false }),
      ClickedConfirmErase: () => $.evolve({ erasing: false }).emit(SettingsEvents.ErasedProgress())
    })
  },
  subscriptions: ({ model }) => [model.testing && Subscription.make("microphone", model.run, () => microphone)],
  head: () => [Head.title("Settings")],
  view: (h, model) => {
    const { settings } = h.props
    const toggle = (label: string, on: boolean, message: SettingsMessage, note: string) =>
      h.div.class("setting").children(
        h.div.class("setting-text").children(h.h3(label), h.p(note)),
        h.button.class("toggle").attrs({ type: "button", "aria-pressed": `${on}`, "aria-label": label })
          .on("click", message).children(on ? "On" : "Off")
      )
    return h.div.class("settings").children(
      h.h1("Settings"),
      h.section.class("panel").attr("aria-label", "Listening").children(
        h.h2("How the app hears you"),
        h.div.class("setting").children(
          h.div.class("setting-text").children(
            h.h3("Input"),
            h.p(
              "The microphone listens to a real piano or a keyboard's speakers. The on-screen keys are for ",
              "trying a lesson away from the piano."
            )
          ),
          h.div.class("segmented").attrs({ role: "group", "aria-label": "Input" }).children(
            h.button.attrs({ type: "button", "aria-pressed": `${settings.input === "microphone"}` })
              .on("click", SettingsMessage.ChoseInput({ input: "microphone" })).children("Microphone"),
            h.button.attrs({ type: "button", "aria-pressed": `${settings.input === "keyboard"}` })
              .on("click", SettingsMessage.ChoseInput({ input: "keyboard" })).children("On-screen keys")
          )
        ),
        h.div.class("setting", "mic-check").children(
          h.div.class("setting-text").children(
            h.h3("Microphone check"),
            h.p("Play a few notes, low and high. The bar should jump and the name should match the key."),
            model.problem !== null && h.p.class("problem").attr("role", "alert").children(PROBLEMS[model.problem]),
            model.testing && h.div.class("meter", "large").children(
              h.span.class("meter-bar").attr("aria-hidden", "true").children(
                h.span.class("meter-fill").style({ width: `${Math.round((model.level?.level ?? 0) * 100)}%` })
              ),
              h.span.class("meter-note").attr("role", "status").children(
                !model.open ? "Opening the microphone…" : model.level === null ? "Play a note." : tuning(model.level)
              )
            )
          ),
          h.button.attr("type", "button").on("click", SettingsMessage.ClickedTest())
            .children(model.testing ? "Stop" : "Check the microphone")
        ),
        toggle(
          "Any octave counts",
          settings.anyOctave,
          SettingsMessage.ToggledAnyOctave(),
          "Accept the right note in the wrong octave. Turn this on if low notes are often marked wrong: small microphones hear them poorly."
        ),
        h.div.class("setting").children(
          h.div.class("setting-text").children(
            h.h3("Timing delay"),
            h.p(
              "Sound takes a moment to leave the speakers and come back through the microphone. The app measures ",
              "this from your playing and adjusts it after each timed run. Raise it if you are marked late when ",
              "you are sure you were not."
            )
          ),
          h.label.class("slider").children(
            h.span.class("slider-value").children(`${settings.delay} ms`),
            h.input.attrs({ type: "range", min: "0", max: "350", step: "5", "aria-label": "Timing delay" })
              .value(String(settings.delay))
              .on("input", ({ value }) => SettingsMessage.ChangedDelay({ delay: Number(value) }))
          )
        )
      ),
      h.section.class("panel").attr("aria-label", "The page").children(
        h.h2("The page"),
        toggle(
          "Metronome click",
          settings.click,
          SettingsMessage.ToggledClick(),
          "With the click off, the beat still flashes above the music."
        ),
        toggle(
          "Note names",
          settings.names,
          SettingsMessage.ToggledNames(),
          "Print each note's letter under it. Useful for a first look; turn it off to practise reading."
        )
      ),
      h.section.class("panel").attr("aria-label", "Progress").children(
        h.h2("Progress"),
        h.div.class("setting").children(
          h.div.class("setting-text").children(
            h.h3("Start again"),
            h.p("Stars and settings are kept in this browser only. Erasing them cannot be undone.")
          ),
          model.erasing
            ? h.div.class("confirm").children(
              h.button.class("danger").attr("type", "button").on("click", SettingsMessage.ClickedConfirmErase())
                .children("Erase everything"),
              h.button.attr("type", "button").on("click", SettingsMessage.ClickedKeep()).children("Keep it")
            )
            : h.button.attr("type", "button").on("click", SettingsMessage.ClickedErase()).children("Erase progress…")
        )
      )
    )
  }
})
