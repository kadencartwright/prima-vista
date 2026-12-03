/**
 * Sets a score on staves: where every clef, note, stem, beam and rest goes.
 *
 * The layout is plain data in staff units (ten to the gap between two staff
 * lines), with no drawing in it, so it can be tested and the view only has to
 * turn each shape into an SVG element. Glyphs are characters of a SMuFL music
 * font (Bravura), whose origin sits on the staff line or space they belong to.
 *
 * Notes are spaced in proportion to time within a bar. That is cruder than
 * printed music, but it makes the page a timeline: the cursor moves at an even
 * pace, and where a note sits shows when it is played.
 */
import * as Pitch from "#domain/Pitch"
import type { Hand, Note, Score } from "#domain/Score"
import { barTicks, notesOf, startTick, TICKS_PER_QUARTER } from "#domain/Score"

/** The gap between two staff lines. */
export const SPACE = 10

export const GLYPH = {
  brace: "",
  gClef: "",
  fClef: "",
  timeSig: (digit: number) => String.fromCodePoint(0xe080 + digit),
  noteheadWhole: "",
  noteheadHalf: "",
  noteheadBlack: "",
  noteheadX: "",
  flagUp: "",
  flagDown: "",
  flat: "",
  natural: "",
  sharp: "",
  restWhole: "",
  restHalf: "",
  restQuarter: "",
  restEighth: "",
  dot: ""
} as const

export type Shape =
  | { readonly type: "glyph"; readonly x: number; readonly y: number; readonly code: string; readonly size: number }
  | {
    readonly type: "line"
    readonly x1: number
    readonly y1: number
    readonly x2: number
    readonly y2: number
    readonly width: number
  }
  | { readonly type: "polygon"; readonly points: string }
  | {
    readonly type: "text"
    readonly x: number
    readonly y: number
    readonly text: string
    readonly role: "finger" | "name"
  }

/** One note (or chord) and everything drawn for it, so it can be coloured as one. */
export interface NoteShapes {
  readonly hand: Hand
  /** Index into that hand's notes. */
  readonly index: number
  readonly midis: ReadonlyArray<number>
  /** Left edge of the notehead. */
  readonly x: number
  /** Centre of each notehead. */
  readonly ys: ReadonlyArray<number>
  readonly system: number
  readonly shapes: ReadonlyArray<Shape>
  /** The note's letter names, lowest first. */
  readonly names: ReadonlyArray<string>
}

export interface BarBox {
  readonly start: number
  readonly end: number
  /** Where the bar's first and last tick fall. */
  readonly x0: number
  readonly x1: number
}

export interface StaffBox {
  readonly clef: "treble" | "bass"
  /** The top line. */
  readonly top: number
}

export interface SystemBox {
  readonly top: number
  readonly bottom: number
  readonly staves: ReadonlyArray<StaffBox>
  readonly bars: ReadonlyArray<BarBox>
}

export interface Engraving {
  readonly width: number
  readonly height: number
  readonly systems: ReadonlyArray<SystemBox>
  /** Staves, clefs, signatures, barlines, rests and beams. */
  readonly fixtures: ReadonlyArray<Shape>
  readonly notes: ReadonlyArray<NoteShapes>
}

export interface LayoutOptions {
  readonly width: number
  readonly barsPerSystem: number
  /** Leave out the time signature and the closing barline: a picture of notes, not a piece. */
  readonly bare?: boolean
}

const FONT_SIZE = SPACE * 4
export const HEAD_WIDTH = 1.18 * SPACE
const WHOLE_WIDTH = 1.69 * SPACE
const STEM_LENGTH = 3.5 * SPACE
const STEM_WIDTH = 1.2
const STAFF_LINE = 1.1
const STAFF_GAP = 6 * SPACE
const MARGIN = 6

// The staff position (white keys from C0) of each clef's top line.
const TOP_STEP = { treble: 38, bass: 26 } as const

// Where each sharp or flat of a key signature sits on the treble staff. The
// bass staff has them two positions lower.
const SHARP_STEPS = [38, 35, 39, 36, 33, 37, 34]
const FLAT_STEPS = [34, 37, 33, 36, 32, 35, 31]

const glyph = (code: string, x: number, y: number, size = FONT_SIZE): Shape => ({ type: "glyph", code, x, y, size })

const line = (x1: number, y1: number, x2: number, y2: number, width: number): Shape => ({
  type: "line",
  x1,
  y1,
  x2,
  y2,
  width
})

const yOfStep = (staff: StaffBox, step: number): number => staff.top + ((TOP_STEP[staff.clef] - step) * SPACE) / 2

/** Where a pitch sits on the staff a hand reads from. */
export const yOfPitch = (system: SystemBox, hand: Hand, step: number): number => {
  const staff = staffOf(system, hand)
  return yOfStep(staff, step)
}

const staffOf = (system: SystemBox, hand: Hand): StaffBox => {
  const wanted = hand === "right" ? "treble" : "bass"
  const staff = system.staves.find((candidate) => candidate.clef === wanted) ?? system.staves[0]
  if (staff === undefined) throw new Error("A system has no staff")
  return staff
}

interface BarSpan {
  readonly start: number
  readonly end: number
}

const barsOf = (score: Score): ReadonlyArray<BarSpan> => {
  const bar = barTicks(score)
  const spans: Array<BarSpan> = []
  if (score.pickup > 0) spans.push({ start: -score.pickup, end: 0 })
  for (let i = 0; i < score.bars; i++) spans.push({ start: i * bar, end: (i + 1) * bar })
  return spans
}

/** How far a hand's notes reach above and below its staff, in staff units. */
const reach = (score: Score, hand: Hand): { readonly above: number; readonly below: number } => {
  const clef = hand === "right" ? "treble" : "bass"
  const steps = notesOf(score, hand).flatMap((note) => note.pitches.map((pitch) => pitch.step))
  const top = TOP_STEP[clef]
  const highest = Math.max(top, ...steps)
  const lowest = Math.min(top - 8, ...steps)
  return { above: ((highest - top) * SPACE) / 2, below: ((top - 8 - lowest) * SPACE) / 2 }
}

const keySignatureWidth = (key: number): number => (key === 0 ? 0 : Math.abs(key) * SPACE + 6)

const durationName = (ticks: number): { readonly base: number; readonly dotted: boolean } => {
  for (const base of [48, 24, 12, 6, 3]) {
    if (ticks === base) return { base, dotted: false }
    if (ticks === base * 1.5) return { base, dotted: true }
  }
  return { base: 12, dotted: false }
}

/** Lays a score out on staves. */
export const layout = (score: Score, options: LayoutOptions): Engraving => {
  const fixtures: Array<Shape> = []
  const notes: Array<NoteShapes> = []
  const systems: Array<SystemBox> = []
  const bars = barsOf(score)
  const bar = barTicks(score)
  const hands: ReadonlyArray<Hand> = score.layout === "grand"
    ? ["right", "left"]
    : score.layout === "treble"
    ? ["right"]
    : ["left"]
  const grand = score.layout === "grand"

  const right = reach(score, "right")
  const left = reach(score, "left")
  // Room above the top staff for high notes and fingering, and below the
  // bottom one for low notes.
  const topHand = hands[0] === "right" ? right : left
  const bottomHand = hands[hands.length - 1] === "right" ? right : left
  const headroom = Math.max(26, topHand.above + 24)
  const footroom = Math.max(26, bottomHand.below + 24)
  const gap = grand ? Math.max(STAFF_GAP, right.below + left.above + 26) : 0
  const staffHeight = 4 * SPACE
  const systemHeight = headroom + staffHeight + (grand ? gap + staffHeight : 0) + footroom

  const left0 = grand ? MARGIN + 14 : MARGIN
  const right0 = options.width - MARGIN
  const clefWidth = 34
  const keyWidth = keySignatureWidth(score.key)
  const timeWidth = 26

  // Bars are shared out between systems; the pickup rides with the first.
  const groups: Array<Array<BarSpan>> = []
  const full = bars.filter((span) => span.start >= 0)
  const pickup = bars.find((span) => span.start < 0)
  // Evenly: sixteen bars at five to a line are four lines of four, not three
  // lines and a bar left over.
  const lines = Math.max(1, Math.ceil(full.length / options.barsPerSystem))
  for (let i = 0, taken = 0; i < lines; i++) {
    const size = Math.ceil((full.length - taken) / (lines - i))
    groups.push(full.slice(taken, taken + size))
    taken += size
  }
  const widest = Math.max(1, ...groups.map((group) => group.length))
  if (pickup !== undefined) groups[0] = [pickup, ...(groups[0] ?? [])]

  groups.forEach((group, systemIndex) => {
    const top = systemIndex * systemHeight
    const staves: Array<StaffBox> = hands.map((hand, i) => ({
      clef: hand === "right" ? "treble" as const : "bass" as const,
      top: top + headroom + i * (staffHeight + gap)
    }))
    const first = staves[0]
    const last = staves[staves.length - 1]
    if (first === undefined || last === undefined) return
    const staffBottom = last.top + staffHeight

    // Share the width between the bars by their length, so a pickup bar is
    // narrow. A short last system keeps the bar width of a full one, and its
    // staff stops at the final barline.
    const musicLeft = left0 + clefWidth + keyWidth + (systemIndex === 0 ? timeWidth + 8 : 4)
    const padLeft = 16
    const padRight = 8
    const weight = (span: BarSpan) => Math.max(0.3, (span.end - span.start) / bar)
    const weights = group.reduce((sum, span) => sum + weight(span), 0)
    const total = Math.max(weights, systemIndex === groups.length - 1 && groups.length > 1 ? widest : 0)
    const unit = (right0 - musicLeft) / total
    const staffRight = musicLeft + unit * weights

    // Staff lines, clef, key signature and, on the first system, the time.
    for (const staff of staves) {
      for (let i = 0; i < 5; i++) {
        fixtures.push(line(left0, staff.top + i * SPACE, staffRight, staff.top + i * SPACE, STAFF_LINE))
      }
      fixtures.push(
        staff.clef === "treble"
          ? glyph(GLYPH.gClef, left0 + 8, staff.top + 3 * SPACE)
          : glyph(GLYPH.fClef, left0 + 8, staff.top + SPACE)
      )
      const steps = score.key >= 0 ? SHARP_STEPS : FLAT_STEPS
      for (let i = 0; i < Math.abs(score.key); i++) {
        const step = (steps[i] ?? 34) - (staff.clef === "bass" ? 14 : 0)
        fixtures.push(
          glyph(score.key > 0 ? GLYPH.sharp : GLYPH.flat, left0 + clefWidth + 4 + i * SPACE, yOfStep(staff, step))
        )
      }
      if (systemIndex === 0 && options.bare !== true) {
        const x = left0 + clefWidth + keyWidth + 6
        fixtures.push(glyph(GLYPH.timeSig(score.beats), x, staff.top + SPACE))
        fixtures.push(glyph(GLYPH.timeSig(4), x, staff.top + 3 * SPACE))
      }
    }
    fixtures.push(line(left0, first.top, left0, staffBottom, 1.4))
    if (grand) {
      const height = staffBottom - first.top
      fixtures.push(glyph(GLYPH.brace, left0 - 13, staffBottom, (FONT_SIZE * height) / (4 * SPACE)))
    }

    let x = musicLeft
    const boxes: Array<BarBox> = []
    group.forEach((span, i) => {
      const width = unit * weight(span)
      const end = x + width
      // The pickup's notes sit against its barline rather than spread out.
      boxes.push({ start: span.start, end: span.end, x0: x + padLeft, x1: end - padRight })
      const final = systemIndex === groups.length - 1 && i === group.length - 1
      if (final && options.bare === true) {
        fixtures.push(line(end, first.top, end, staffBottom, 1.2))
      } else if (final) {
        fixtures.push(line(end - 5, first.top, end - 5, staffBottom, 1.2))
        fixtures.push(line(end - 1.5, first.top, end - 1.5, staffBottom, 3.4))
      } else {
        fixtures.push(line(end, first.top, end, staffBottom, 1.2))
      }
      x = end
    })
    systems.push({ top, bottom: top + systemHeight, staves, bars: boxes })
  })

  const locate = (tick: number): { readonly system: number; readonly box: BarBox } | undefined => {
    for (let s = 0; s < systems.length; s++) {
      const box = systems[s]?.bars.find((candidate) => tick >= candidate.start && tick < candidate.end)
      if (box !== undefined) return { system: s, box }
    }
    return undefined
  }
  const xIn = (box: BarBox, tick: number): number =>
    box.x0 + ((tick - box.start) / Math.max(1, box.end - box.start)) * (box.x1 - box.x0)

  const keyAlters = Pitch.keyAlterations(score.key)

  for (const hand of hands) {
    const handNotes = notesOf(score, hand)
    // Accidentals last to the end of the bar, on their own line or space.
    let accidentalBar = Number.NaN
    let altered = new Map<number, number>()

    // Pairs of eighth notes within a beat share a beam.
    const beamWith = new Map<number, number>()
    handNotes.forEach((note, i) => {
      const next = handNotes[i + 1]
      if (next === undefined || note.duration !== 6 || next.duration !== 6) return
      if (note.pitches.length === 0 || next.pitches.length === 0 || beamWith.has(i)) return
      const beat = Math.floor(note.start / TICKS_PER_QUARTER)
      if (note.start % TICKS_PER_QUARTER === 0 && Math.floor(next.start / TICKS_PER_QUARTER) === beat) {
        beamWith.set(i, i + 1)
        beamWith.set(i + 1, i)
      }
    })

    const stemUp = (note: Note, staff: StaffBox): boolean => {
      const middle = TOP_STEP[staff.clef] - 4
      const steps = note.pitches.map((pitch) => pitch.step)
      const far = steps.reduce((best, step) => Math.abs(step - middle) > Math.abs(best - middle) ? step : best, middle)
      return far < middle
    }

    handNotes.forEach((note, index) => {
      const place = locate(note.start)
      if (place === undefined) return
      const system = systems[place.system]
      if (system === undefined) return
      const staff = staffOf(system, hand)
      const x = xIn(place.box, note.start)
      const { base, dotted } = durationName(note.duration)

      if (note.pitches.length === 0) {
        // A rest that fills its bar is a whole rest in the middle of it.
        const fills = note.start === place.box.start && note.start + note.duration >= place.box.end
        if (fills) {
          fixtures.push(glyph(GLYPH.restWhole, (place.box.x0 + place.box.x1) / 2 - 10, staff.top + SPACE))
          return
        }
        const code = base >= 48
          ? GLYPH.restWhole
          : base === 24
          ? GLYPH.restHalf
          : base === 12
          ? GLYPH.restQuarter
          : GLYPH.restEighth
        const y = base >= 48 ? staff.top + SPACE : staff.top + 2 * SPACE
        fixtures.push(glyph(code, x, y))
        if (dotted) fixtures.push(glyph(GLYPH.dot, x + 14, staff.top + 1.5 * SPACE))
        return
      }

      if (place.box.start !== accidentalBar) {
        accidentalBar = place.box.start
        altered = new Map()
      }

      const shapes: Array<Shape> = []
      const headCode = base >= 48 ? GLYPH.noteheadWhole : base === 24 ? GLYPH.noteheadHalf : GLYPH.noteheadBlack
      const headWidth = base >= 48 ? WHOLE_WIDTH : HEAD_WIDTH
      const ys = note.pitches.map((pitch) => yOfStep(staff, pitch.step))
      const top = TOP_STEP[staff.clef]

      note.pitches.forEach((pitch, i) => {
        const y = ys[i] ?? 0
        shapes.push(glyph(headCode, x, y))
        // Short lines carry the staff on to notes above and below it.
        for (let step = top + 2; step <= pitch.step; step += 2) {
          shapes.push(line(x - 4, yOfStep(staff, step), x + headWidth + 4, yOfStep(staff, step), STAFF_LINE))
        }
        for (let step = top - 10; step >= pitch.step; step -= 2) {
          shapes.push(line(x - 4, yOfStep(staff, step), x + headWidth + 4, yOfStep(staff, step), STAFF_LINE))
        }
        const letter = ((pitch.step % 7) + 7) % 7
        const expected = altered.get(pitch.step) ?? keyAlters[letter] ?? 0
        if (pitch.alter !== expected) {
          const code = pitch.alter > 0 ? GLYPH.sharp : pitch.alter < 0 ? GLYPH.flat : GLYPH.natural
          shapes.push(glyph(code, x - 12, y))
          altered.set(pitch.step, pitch.alter)
        }
        if (dotted) {
          // A dot beside a note on a line moves up into the space.
          const onLine = (top - pitch.step) % 2 === 0
          shapes.push(glyph(GLYPH.dot, x + headWidth + 5, onLine ? y - SPACE / 2 : y))
        }
      })

      const up = stemUp(note, staff)
      const lowY = Math.max(...ys)
      const highY = Math.min(...ys)
      if (base < 48) {
        const partner = beamWith.get(index)
        const stemX = up ? x + HEAD_WIDTH - STEM_WIDTH / 2 : x + STEM_WIDTH / 2
        if (partner === undefined) {
          const from = up ? lowY - 1.7 : highY + 1.7
          const to = up ? highY - STEM_LENGTH : lowY + STEM_LENGTH
          shapes.push(line(stemX, from, stemX, to, STEM_WIDTH))
          if (base === 6) {
            shapes.push(glyph(up ? GLYPH.flagUp : GLYPH.flagDown, stemX - STEM_WIDTH / 2, to))
          }
        } else if (partner > index) {
          // The first of a beamed pair draws both stems and the beam.
          const other = handNotes[partner]
          const otherPlace = other === undefined ? undefined : locate(other.start)
          if (other !== undefined && otherPlace !== undefined) {
            const otherX = xIn(otherPlace.box, other.start)
            const otherYs = other.pitches.map((pitch) => yOfStep(staff, pitch.step))
            const middle = staff.top + 2 * SPACE
            const all = [...ys, ...otherYs]
            const far = all.reduce((best, y) => Math.abs(y - middle) > Math.abs(best - middle) ? y : best, middle)
            const beamUp = far > middle
            const tip = (noteYs: ReadonlyArray<number>) =>
              beamUp ? Math.min(...noteYs) - STEM_LENGTH : Math.max(...noteYs) + STEM_LENGTH
            let tip1 = tip(ys)
            let tip2 = tip(otherYs)
            // A beam leans with the notes, but never by more than one space:
            // the stem of the note nearer the beam is drawn longer.
            if (Math.abs(tip2 - tip1) > SPACE) {
              const anchor = beamUp ? Math.min(tip1, tip2) : Math.max(tip1, tip2)
              const other = beamUp ? anchor + SPACE : anchor - SPACE
              tip1 = tip1 === anchor ? anchor : other
              tip2 = tip2 === anchor ? anchor : other
            }
            const x1 = beamUp ? x + HEAD_WIDTH - STEM_WIDTH / 2 : x + STEM_WIDTH / 2
            const x2 = beamUp ? otherX + HEAD_WIDTH - STEM_WIDTH / 2 : otherX + STEM_WIDTH / 2
            const thickness = beamUp ? SPACE / 2 : -SPACE / 2
            shapes.push(line(x1, beamUp ? lowY - 1.7 : highY + 1.7, x1, tip1, STEM_WIDTH))
            fixtures.push(
              line(x2, beamUp ? Math.max(...otherYs) - 1.7 : Math.min(...otherYs) + 1.7, x2, tip2, STEM_WIDTH)
            )
            fixtures.push({
              type: "polygon",
              points: [
                [x1 - STEM_WIDTH / 2, tip1],
                [x2 + STEM_WIDTH / 2, tip2],
                [x2 + STEM_WIDTH / 2, tip2 + thickness],
                [x1 - STEM_WIDTH / 2, tip1 + thickness]
              ].map(([px, py]) => `${px},${py}`).join(" ")
            })
          }
        }
      }

      if (note.finger !== null) {
        const above = hand === "right"
        const y = above
          ? Math.min(staff.top, highY - (up ? STEM_LENGTH : 0)) - 9
          : Math.max(staff.top + 4 * SPACE, lowY + (up ? 0 : STEM_LENGTH)) + 17
        shapes.push({ type: "text", x: x + headWidth / 2, y, text: String(note.finger), role: "finger" })
      }

      notes.push({
        hand,
        index,
        midis: note.pitches.map((pitch) => pitch.midi),
        x,
        ys,
        system: place.system,
        shapes,
        names: note.pitches.map(Pitch.formatName)
      })
    })
  }

  return { width: options.width, height: systems.length * systemHeight, systems, fixtures, notes }
}

/** Where a moment in the music falls on the page. */
/** Ticks at the end of a bar in which the cursor crosses the barline. */
const CURSOR_WARP = 3
/** The space between one bar's music and the next: the padding either side of a barline. */
const BAR_GAP = 24

export const positionOf = (
  engraving: Engraving,
  score: Score,
  tick: number
): { readonly system: number; readonly x: number } => {
  const first = startTick(score)
  const clamped = Math.max(first, tick)
  for (let s = 0; s < engraving.systems.length; s++) {
    const system = engraving.systems[s]
    if (system === undefined) continue
    for (const box of system.bars) {
      if (clamped >= box.start && clamped < box.end) {
        // The cursor is over a note exactly when the note is due. The gap
        // around the barline is crossed in the bar's last sixteenth, where
        // nothing here is ever written.
        const length = Math.max(1, box.end - box.start)
        const warp = Math.min(length, CURSOR_WARP)
        const fraction = (clamped - box.start) / length
        const hurry = Math.max(0, clamped - (box.end - warp)) / warp
        return { system: s, x: box.x0 + fraction * (box.x1 - box.x0) + hurry * BAR_GAP + HEAD_WIDTH / 2 }
      }
    }
  }
  const last = engraving.systems[engraving.systems.length - 1]
  const box = last?.bars[last.bars.length - 1]
  return { system: Math.max(0, engraving.systems.length - 1), x: box === undefined ? 0 : box.x1 + 8 }
}
