/**
 * What gets deployed: the built site, as a Cloudflare Worker that serves
 * static assets. There is no server code. Progress is kept in the browser.
 */
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Effect from "effect/Effect"

export const outputs = Effect.gen(function*() {
  const site = yield* Cloudflare.Website.Vite("PrimaVista", {
    assets: {
      // Lesson addresses such as /lesson/2-3 are routes in the app, not files.
      notFoundHandling: "single-page-application"
    }
  })
  return { url: site.url }
})
