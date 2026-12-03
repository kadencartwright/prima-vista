import "./app.css"
import { Effect, Layer } from "effect"
import { Router } from "effect/ui"
import { BrowserHost, BrowserRouter } from "effect/ui/html"
import * as AudioEngine from "#audio/AudioEngine"
import * as Storage from "#services/Storage"
import { App } from "./App.ts"
import { AppRoute } from "./routes.ts"

// The root starts from the address in the bar and whatever was saved.
const props = Effect.gen(function*() {
  const { route } = yield* Router.props(AppRoute)
  const storage = yield* Storage.Storage
  return { route, saved: yield* storage.load }
})

export const Main = Layer.suspend(() => BrowserHost.mount(App, props, document.getElementById("app")!)).pipe(
  Layer.provide([BrowserRouter.layer({ routes: AppRoute }), AudioEngine.layerBrowser, Storage.layerBrowser])
)

Layer.launch(Main).pipe(Effect.runFork)
