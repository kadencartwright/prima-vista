/**
 * Keeps what the app remembers in the browser's local storage.
 */
import { Context, Effect, Layer, Schema } from "effect"
import * as Saved from "#domain/Saved"

const KEY = "prima-vista/v1"

const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Saved.Saved))
const encode = Schema.encodeSync(Schema.fromJsonString(Saved.Saved))

export class Storage extends Context.Service<Storage, {
  readonly load: Effect.Effect<Saved.Saved>
  readonly save: (saved: Saved.Saved) => Effect.Effect<void>
}>()("prima-vista/Storage") {}

/** Reads and writes `localStorage`. Anything unreadable starts afresh. */
export const layerBrowser: Layer.Layer<Storage> = Layer.succeed(
  Storage,
  Storage.of({
    load: Effect.sync(() => {
      try {
        const text = localStorage.getItem(KEY)
        if (text === null) return Saved.empty
        const saved = decode(text)
        return saved._tag === "Some" ? saved.value : Saved.empty
      } catch {
        // Storage can be switched off; the app still works, it just forgets.
        return Saved.empty
      }
    }),
    save: (saved) =>
      Effect.sync(() => {
        try {
          localStorage.setItem(KEY, encode(saved))
        } catch {
          // Full or switched off: nothing useful to do about it.
        }
      })
  })
)

/** Remembers in memory only, for tests. */
export const layerMemory = (initial: Saved.Saved = Saved.empty): Layer.Layer<Storage> =>
  Layer.sync(Storage, () => {
    let current = initial
    return Storage.of({
      load: Effect.sync(() => current),
      save: (saved) =>
        Effect.sync(() => {
          current = saved
        })
    })
  })
