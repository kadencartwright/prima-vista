import { Schema } from "effect"
import { Route } from "effect/ui"

export const AppRoute = Route.union({
  Course: Route.make("/"),
  Lesson: Route.make("/lesson/:id", { params: { id: Schema.String } }),
  Settings: Route.make("/settings"),
  NotFound: Route.make("/*")
})
