/**
 * A page of music: the engraving, drawn as SVG and coloured by how each note
 * was played.
 *
 * It is a component of its own so that it only redraws when the music or the
 * marks change. The page around it redraws on every animation frame to move
 * the cursor, and the cursor is drawn over the top of the sheet, not in it.
 */
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import * as Grading from "#domain/Grading"
import * as Pitch from "#domain/Pitch"
import * as Score from "#domain/Score"
import type { Engraving, NoteShapes, Shape, SystemBox } from "#engraving/layout"
import { GLYPH, HEAD_WIDTH, layout, SPACE, yOfPitch } from "#engraving/layout"

/** How much room there is: decides how many bars go on a line. */
export const SheetSize = Schema.Literals(["narrow", "medium", "wide"])
export type SheetSize = typeof SheetSize.Type

const PAGE: Record<SheetSize, { readonly width: number; readonly barsPerSystem: number }> = {
  narrow: { width: 460, barsPerSystem: 2 },
  medium: { width: 720, barsPerSystem: 3 },
  wide: { width: 1000, barsPerSystem: 4 }
}

const cache = new WeakMap<Score.Score, Map<string, Engraving>>()

/** The engraving of a score at a size. Laid out once and kept. */
export const engrave = (score: Score.Score, size: SheetSize, figure = false): Engraving => {
  const bySize = cache.get(score) ?? new Map<string, Engraving>()
  cache.set(score, bySize)
  const key = `${size}:${figure}`
  const known = bySize.get(key)
  if (known !== undefined) return known
  const page = PAGE[size]
  const engraving = figure
    ? layout(score, { width: 60 + 62 * Score.onsets(score).length, barsPerSystem: 1, bare: true })
    // Pieces in three time have shorter bars, so one more fits on a line.
    : layout(score, {
      width: page.width,
      barsPerSystem: page.barsPerSystem + (score.beats <= 3 && size !== "narrow" ? 1 : 0)
    })
  bySize.set(key, engraving)
  return engraving
}

const draw = <M>(h: Html.H<M>, shape: Shape, key: string) => {
  switch (shape.type) {
    case "glyph":
      return h.svgText.key(key).class("glyph").attrs({
        x: String(shape.x),
        y: String(shape.y),
        "font-size": String(shape.size)
      }).children(shape.code)
    case "line":
      return h.line.key(key).attrs({
        x1: String(shape.x1),
        y1: String(shape.y1),
        x2: String(shape.x2),
        y2: String(shape.y2),
        "stroke-width": String(shape.width)
      })
    case "polygon":
      return h.polygon.key(key).attr("points", shape.points)
    case "text":
      return h.svgText.key(key).class(shape.role).attrs({
        x: String(shape.x),
        y: String(shape.y),
        "text-anchor": "middle"
      }).children(shape.text)
  }
}

// The worst of a chord's marks stands for the chord.
const SEVERITY: ReadonlyArray<Grading.MarkKind> = [
  "wrong",
  "missed",
  "retried",
  "early",
  "late",
  "current",
  "pending",
  "good"
]

const markOf = (note: NoteShapes, marks: Readonly<Record<string, Grading.Mark>>): Grading.MarkKind => {
  const kinds = note.midis.map((midi) =>
    marks[Grading.targetKey({ hand: note.hand, index: note.index, midi })]?.kind ?? "pending"
  )
  return SEVERITY.find((kind) => kinds.includes(kind)) ?? "pending"
}

/** Where the name under a note goes: below the staff the hand reads from. */
const nameY = (system: SystemBox, note: NoteShapes): number => {
  const staff = system.staves.find((candidate) => candidate.clef === (note.hand === "right" ? "treble" : "bass")) ??
    system.staves[0]
  const bottom = (staff?.top ?? 0) + 4 * SPACE
  return Math.max(bottom, ...note.ys) + 24
}

const describe = (score: Score.Score): string => {
  const count = Score.onsets(score).length
  const staves = score.layout === "grand" ? "both hands" : score.layout === "treble" ? "right hand" : "left hand"
  return `${score.title}: ${count} notes for the ${staves}, ${score.beats} beats in a bar, in ${Pitch.keyName(score.key)}.`
}

export const Sheet = Html.component({
  name: "Sheet",
  props: Schema.Struct({
    score: Score.Score,
    marks: Schema.Record(Schema.String, Grading.Mark),
    size: SheetSize,
    /** Print each note's letter under it. */
    names: Schema.Boolean,
    /** A picture of a few notes, not a piece: no time signature, no marks. */
    figure: Schema.Boolean
  }),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { score, marks, size, names, figure } = h.props
    const plain = figure
    const engraving = engrave(score, size, figure)
    return h.svg.class("sheet", figure && "figure").attrs({
      viewBox: `0 0 ${engraving.width} ${engraving.height}`,
      role: "img",
      "aria-label": describe(score)
    }).children(
      h.g.class("fixtures").children(engraving.fixtures.map((shape, i) => draw(h, shape, `f${i}`))),
      engraving.notes.map((note) => {
        const kind = plain ? "pending" : markOf(note, marks)
        const system = engraving.systems[note.system]
        // A wrong key is shown where it would be written, as a cross.
        const ghosts = plain || system === undefined ? [] : note.midis.flatMap((midi) => {
          const played = marks[Grading.targetKey({ hand: note.hand, index: note.index, midi })]?.played
          if (played === null || played === undefined) return []
          return [{ y: yOfPitch(system, note.hand, Pitch.spell(played, score.key).step), key: `${midi}` }]
        })
        return h.g.key(`${note.hand}:${note.index}`).class("note", kind).attrs({
          "data-mark": kind,
          "data-keys": note.midis.join(" "),
          "data-at": `${note.system}:${(note.x + HEAD_WIDTH / 2).toFixed(2)}`
        }).children(
          note.shapes.map((shape, i) => draw(h, shape, `s${i}`)),
          ghosts.map((ghost) =>
            h.svgText.key(`ghost${ghost.key}`).class("glyph", "ghost").attrs({
              x: String(note.x + 15),
              y: String(ghost.y),
              "font-size": String(SPACE * 4)
            }).children(GLYPH.noteheadX)
          ),
          names && system !== undefined && h.svgText.key("name").class("name").attrs({
            x: String(note.x + 6),
            y: String(nameY(system, note)),
            "text-anchor": "middle"
          }).children(note.names.join(" "))
        )
      })
    )
  }
})
