/**
 * The root: it holds the route and everything the app remembers, and saves
 * what changes.
 */
import { Effect, Schema } from "effect"
import { Command, Component, Head, Router, UiSchema } from "effect/ui"
import { Html, HtmlHead } from "effect/ui/html"
import * as Saved from "#domain/Saved"
import { Storage } from "#services/Storage"
import { CoursePage } from "./pages/CoursePage.ts"
import { LessonPage } from "./pages/LessonPage.ts"
import { SettingsPage } from "./pages/SettingsPage.ts"
import { AppRoute } from "./routes.ts"

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  FinishedLesson: {
    lessonId: Schema.String,
    stars: Schema.Number,
    score: Schema.Number,
    timed: Schema.Boolean,
    bias: Schema.NullOr(Schema.Number),
    hits: Schema.Number
  },
  ChangedSettings: { settings: Saved.Settings },
  ChangedLesson: { lessonId: Schema.String, seed: Schema.Number, tempo: Schema.Number },
  ErasedProgress: {}
})

/** Writes what the app remembers to storage. */
export class SaveState extends Command.Service<SaveState>()("app/SaveState", {
  args: { saved: Saved.Saved }
}) {
  static readonly layer = this.toLayer(Effect.gen(function*() {
    const storage = yield* Storage
    return ({ saved }) => storage.save(saved)
  }))
}

export const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute, saved: Saved.Saved }),
  model: Schema.Struct({ route: AppRoute, saved: Saved.Saved }),
  message: AppMessage
}).make({
  init: ($) => ({ route: $.props.route, saved: $.props.saved }),
  update: ($, message) => {
    const save = (saved: Saved.Saved) => $.evolve({ saved }).run(SaveState.make({ saved }))
    return AppMessage.match(message, {
      ChangedRoute: ({ route }) => $.evolve({ route }),
      FinishedLesson: ({ lessonId, stars, score, timed, bias, hits }) => {
        const recorded = Saved.recordAttempt($.model.saved, lessonId, { stars, score, timed })
        return save(
          bias === null ? recorded : { ...recorded, settings: Saved.learnDelay(recorded.settings, bias, hits) }
        )
      },
      ChangedSettings: ({ settings }) => save({ ...$.model.saved, settings }),
      ChangedLesson: ({ lessonId, seed, tempo }) =>
        save(Saved.updateRecord($.model.saved, lessonId, (record) => ({ ...record, seed, tempo }))),
      ErasedProgress: () => save(Saved.empty)
    })
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route }))
  ],
  head: () => [Head.titleTemplate((title) => `${title} · Prima Vista`), HtmlHead.lang("en")],
  view: (h, model) => {
    const { route, saved } = model
    const at = (tag: typeof route._tag) => route._tag === tag ? "page" as const : undefined
    return h.div.class("app").children(
      h.header.class("masthead").children(
        h.a.class("brand").attr("href", AppRoute.Course.href()).children(
          h.span.class("brand-mark").attr("aria-hidden", "true").children(""),
          h.span.class("brand-name").children("Prima Vista")
        ),
        h.nav.attr("aria-label", "Main").children(
          h.a.attrs({ href: AppRoute.Course.href(), "aria-current": at("Course") }).children("Course"),
          h.a.attrs({ href: AppRoute.Settings.href(), "aria-current": at("Settings") }).children("Settings")
        )
      ),
      h.main.children(
        AppRoute.match(route, {
          Course: (route) => CoursePage(h, { key: AppRoute.printPath(route), props: { saved } }),
          Lesson: (route) =>
            LessonPage(h, {
              key: AppRoute.printPath(route),
              props: {
                lessonId: route.params.id,
                settings: saved.settings,
                record: Saved.recordOf(saved, route.params.id)
              },
              onEmit: {
                Finished: (event) => AppMessage.FinishedLesson(event),
                ChangedSettings: ({ settings }) => AppMessage.ChangedSettings({ settings }),
                ChangedLesson: (event) => AppMessage.ChangedLesson(event)
              }
            }),
          Settings: (route) =>
            SettingsPage(h, {
              key: AppRoute.printPath(route),
              props: { settings: saved.settings },
              onEmit: {
                ChangedSettings: ({ settings }) => AppMessage.ChangedSettings({ settings }),
                ErasedProgress: () => AppMessage.ErasedProgress()
              }
            }),
          NotFound: () =>
            h.section.class("empty").children(
              h.h1("There is nothing at this address"),
              h.p(h.a.attr("href", AppRoute.Course.href()).children("Back to the course"))
            )
        })
      ),
      h.footer.class("colophon").children(
        h.p(
          "Only the start of each note is marked: which key, and when. Music set in Bravura. ",
          h.a.attr("href", "https://github.com/kadencartwright/prima-vista").children("Source")
        )
      )
    )
  }
})

export const App = AppNoDeps.pipe(Component.provide(SaveState.layer))
