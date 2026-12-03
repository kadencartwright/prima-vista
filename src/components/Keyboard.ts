/**
 * A piano keyboard drawn with buttons: for showing where a note is, and for
 * playing without a piano.
 */
import type { Html } from "effect/ui/html"
import * as Pitch from "#domain/Pitch"

export interface KeyboardOptions<M> {
  /** The lowest and highest key to cover. Whole octaves around them are drawn. */
  readonly low: number
  readonly high: number
  /** Keys to pick out, each with a class of its own. */
  readonly lit?: ReadonlyMap<number, string>
  /** Print the letter on the lit keys and on every C. */
  readonly labels?: boolean
  /** The message for a key press. Without it the keyboard is a picture. */
  readonly onPress?: (midi: number) => M
}

const whiteKeysBefore = (midi: number, low: number): number => {
  let count = 0
  for (let key = low; key < midi; key++) if (!Pitch.isBlackKey(key)) count++
  return count
}

/** The C at or below a key, and the B at or above another. */
export const octaves = (low: number, high: number): { readonly low: number; readonly high: number } => ({
  low: Math.floor(low / 12) * 12,
  high: Math.floor(high / 12) * 12 + 11
})

export const Keyboard = <M>(h: Html.H<M>, options: KeyboardOptions<M>) => {
  const { low, high } = octaves(options.low, options.high)
  const keys = Array.from({ length: high - low + 1 }, (_, i) => low + i)
  const whites = keys.filter((midi) => !Pitch.isBlackKey(midi)).length
  const width = 100 / whites
  const press = options.onPress

  return h.div.class("keyboard", press === undefined ? "picture" : "playable").attrs({
    role: "group",
    "aria-label": press === undefined ? "Where the notes are on the keyboard" : "Piano keyboard"
  }).children(
    keys.map((midi) => {
      const black = Pitch.isBlackKey(midi)
      const lit = options.lit?.get(midi)
      const name = Pitch.nameOfMidi(midi)
      const label = options.labels === true && (lit !== undefined || (!black && midi % 12 === 0))
        ? midi === Pitch.MIDDLE_C && lit === undefined ? "Middle C" : name.replace(/-?\d+$/, "")
        : ""
      // A black key straddles the join between two white ones.
      const left = black ? whiteKeysBefore(midi, low) * width - width * 0.3 : whiteKeysBefore(midi, low) * width
      const key = h.button.key(String(midi))
        .class("key", black ? "black" : "white", lit)
        .attrs({ type: "button", "aria-label": name, "data-midi": String(midi) })
        .style({ left: `${left}%`, width: `${black ? width * 0.6 : width}%` })
        .children(label !== "" && h.span.class("key-label").children(label))
      return press === undefined
        ? key.attr("tabindex", "-1").attr("aria-hidden", "true")
        : key.on("pointerdown", press(midi))
    })
  )
}
