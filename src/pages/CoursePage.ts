/**
 * The course map: every unit and lesson, with the stars earned so far.
 */
import { Schema } from "effect"
import { Head } from "effect/ui"
import { Html } from "effect/ui/html"
import * as Curriculum from "#domain/Curriculum"
import * as Saved from "#domain/Saved"
import { AppRoute } from "../routes.ts"

const starsText = (stars: number): string => "★".repeat(stars) + "☆".repeat(3 - stars)

export const CoursePage = Html.component({
  name: "CoursePage",
  props: Schema.Struct({ saved: Saved.Saved }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [Head.title("The course")],
  view: (h) => {
    const { saved } = h.props
    const next = Saved.nextUp(saved)
    const earned = Saved.totalStars(saved)
    const possible = Curriculum.lessons.length * 3
    const started = earned > 0 || Object.keys(saved.lessons).length > 0
    return h.div.class("course").children(
      h.section.class("hero").children(
        h.h1("Read music at the piano, a little further each day."),
        h.p.class("lede").children(
          "Seven units, from Middle C to both hands together. Each lesson shows you something new, then writes ",
          "you a fresh line to read. Play it on your piano: the app listens through the microphone and marks ",
          "every note."
        ),
        h.div.class("hero-actions").children(
          next !== undefined && h.a.class("button", "primary").attr(
            "href",
            AppRoute.Lesson.href({ params: { id: next.id } })
          ).children(started ? `Carry on: ${next.title}` : "Start with Middle C"),
          started && h.p.class("progress").children(
            h.span.class("progress-bar").attr("aria-hidden", "true").children(
              h.span.class("progress-fill").style({ width: `${(earned / possible) * 100}%` })
            ),
            `${earned} of ${possible} stars`
          )
        )
      ),
      Curriculum.units.map((unit) =>
        h.section.key(unit.id).class("unit").attr("aria-labelledby", `unit-${unit.id}`).children(
          h.header.class("unit-head").children(
            h.span.class("unit-number").children(`Unit ${unit.id}`),
            h.h2.id(`unit-${unit.id}`).children(unit.title),
            h.p(unit.summary)
          ),
          h.ol.class("lessons").children(
            unit.lessons.map((lesson) => {
              const record = Saved.recordOf(saved, lesson.id)
              return h.li.key(lesson.id).children(
                h.a.class("lesson-card", lesson.id === next?.id && "next", record.stars > 0 && "earned").attr(
                  "href",
                  AppRoute.Lesson.href({ params: { id: lesson.id } })
                ).children(
                  h.span.class("lesson-kind").children(lesson.piece === null ? "Drill" : "Piece"),
                  h.span.class("lesson-title").children(lesson.title),
                  h.span.class("lesson-summary").children(lesson.summary),
                  h.span.class("lesson-stars").attr(
                    "aria-label",
                    record.stars === 0 ? "No stars yet" : `${record.stars} of 3 stars`
                  ).children(starsText(record.stars))
                )
              )
            })
          )
        )
      )
    )
  }
})
