import { describe, expect, it } from "vitest"
import * as Curriculum from "#domain/Curriculum"
import * as Generator from "#domain/Generator"
import * as Grading from "#domain/Grading"
import * as Pitch from "#domain/Pitch"
import * as Score from "#domain/Score"
import * as Songs from "#domain/Songs"

describe("pitches", () => {
  it("parses names to staff positions and keys", () => {
    expect(Pitch.parse("C4")).toEqual({ step: 28, alter: 0, midi: 60 })
    expect(Pitch.parse("F#4").midi).toBe(66)
    expect(Pitch.parse("Bb3")).toEqual({ step: 27, alter: -1, midi: 58 })
    expect(Pitch.format(Pitch.parse("F#4"))).toBe("F♯4")
  })

  it("knows what a key signature alters", () => {
    expect(Pitch.keyAlterations(2)).toEqual([1, 0, 0, 1, 0, 0, 0])
    expect(Pitch.keyAlterations(-1)).toEqual([0, 0, 0, 0, 0, 0, -1])
  })

  it("rounds a frequency to the nearest key", () => {
    expect(Pitch.midiOfFrequency(440).midi).toBe(69)
    expect(Pitch.midiOfFrequency(262).midi).toBe(60)
  })
})

/** Checks that every bar of a line is exactly full, and that notes never overlap. */
const checkLine = (score: Score.Score, hand: Score.Hand) => {
  const notes = Score.notesOf(score, hand)
  if (notes.length === 0) return
  const bar = Score.barTicks(score)
  let tick = Score.startTick(score)
  for (const note of notes) {
    expect(note.start, `${score.title}: gap or overlap at ${note.start}`).toBe(tick)
    // No note crosses a barline: the course has no ties.
    const inBar = ((note.start % bar) + bar) % bar
    expect(inBar + note.duration, `${score.title}: note crosses a barline at ${note.start}`).toBeLessThanOrEqual(bar)
    tick += note.duration
  }
}

describe("pieces", () => {
  it.each(Songs.all.map((song) => [song.title, song] as const))("%s is written in whole bars", (_title, song) => {
    checkLine(song, "right")
    checkLine(song, "left")
    expect(Score.onsets(song).length).toBeGreaterThan(8)
  })

  it("only the last unit plays two keys at once", () => {
    for (const unit of Curriculum.units) {
      for (const lesson of unit.lessons) {
        if (lesson.piece === null) continue
        expect(Score.isPolyphonic(lesson.piece), lesson.title).toBe(unit.id === "7")
      }
    }
  })
})

describe("the course", () => {
  it("gives every lesson its own id", () => {
    const ids = Curriculum.lessons.map((lesson) => lesson.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const unit of Curriculum.units) {
      unit.lessons.forEach((lesson, i) => expect(lesson.id).toBe(`${unit.id}-${i + 1}`))
    }
  })

  it("writes playable exercises for every drill", () => {
    for (const lesson of Curriculum.lessons.filter((lesson) => lesson.piece === null)) {
      for (let seed = 1; seed <= 40; seed++) {
        const score = Curriculum.exerciseFor(lesson, seed)
        checkLine(score, "right")
        checkLine(score, "left")
        expect(Score.onsets(score).length, lesson.id).toBeGreaterThan(3)
        const spec = lesson.specs[seed % lesson.specs.length]
        const allowed = new Set([...(spec?.right?.pool ?? []), ...(spec?.left?.pool ?? [])].map((name) => Pitch.parse(name).midi))
        for (const onset of Score.onsets(score)) {
          for (const target of onset.targets) expect(allowed.has(target.midi), `${lesson.id} seed ${seed}`).toBe(true)
        }
      }
    }
  })

  it("writes the same exercise for the same seed, and a different one for another", () => {
    const lesson = Curriculum.findLesson("1-3")!
    expect(Curriculum.exerciseFor(lesson, 5)).toEqual(Curriculum.exerciseFor(lesson, 5))
    expect(Curriculum.exerciseFor(lesson, 5)).not.toEqual(Curriculum.exerciseFor(lesson, 6))
  })

  it("keeps to steps when the lesson says so", () => {
    const lesson = Curriculum.findLesson("1-2")!
    for (let seed = 1; seed <= 30; seed++) {
      const notes = Curriculum.exerciseFor(lesson, seed).right.filter((note) => note.pitches.length > 0)
      notes.slice(0, -1).forEach((note, i) => {
        const next = notes[i + 1]
        // The last note returns home, which may be a leap.
        if (next === undefined || i === notes.length - 2) return
        expect(Math.abs((next.pitches[0]?.step ?? 0) - (note.pitches[0]?.step ?? 0))).toBeLessThanOrEqual(1)
      })
    }
  })

  it("passes the tune between the hands one at a time until the last unit", () => {
    for (const id of ["4-1", "4-2", "4-6", "5-8"]) {
      for (let seed = 1; seed <= 20; seed++) {
        expect(Score.isPolyphonic(Curriculum.exerciseFor(Curriculum.findLesson(id)!, seed)), id).toBe(false)
      }
    }
    for (const id of ["7-1", "7-3"]) {
      expect(Score.isPolyphonic(Curriculum.exerciseFor(Curriculum.findLesson(id)!, 3)), id).toBe(true)
    }
  })
})

describe("marking in time", () => {
  const score = Score.make({ title: "t", beats: 4, right: "C4:q D4:q E4:q C4:q | G4:h E4:h" })
  const bpm = 60
  const at = (beat: number) => 10 + beat
  const options = { bpm, origin: 10, now: 100 }
  const kinds = (marks: Grading.Marks) => [...marks.byTarget.values()].map((mark) => mark.kind)

  it("marks a clean performance as good", () => {
    const heard = [[60, 0], [62, 1], [64, 2], [60, 3], [67, 4], [64, 6]].map(([midi, beat]) => ({
      midi: midi!,
      time: at(beat!) + 0.03
    }))
    const marks = Grading.markTimed(score, heard, options)
    expect(kinds(marks)).toEqual(["good", "good", "good", "good", "good", "good"])
    const summary = Grading.summarize(marks)
    expect(summary.score).toBe(100)
    expect(summary.bias).toBeCloseTo(0.03)
    expect(Grading.starsFor(summary, { mode: "tempo", bpm: 60, targetBpm: 60 })).toBe(3)
    expect(Grading.starsFor(summary, { mode: "tempo", bpm: 50, targetBpm: 60 })).toBe(2)
  })

  it("tells early from late, wrong from missed", () => {
    const heard = [
      { midi: 60, time: at(0) - 0.3 },
      { midi: 62, time: at(1) + 0.3 },
      { midi: 65, time: at(2) },
      // The fourth note is never played.
      { midi: 67, time: at(4) },
      { midi: 64, time: at(6) }
    ]
    const marks = Grading.markTimed(score, heard, options)
    expect(kinds(marks)).toEqual(["early", "late", "wrong", "missed", "good", "good"])
    expect(marks.byTarget.get("right:2:64")).toMatchObject({ kind: "wrong", played: 65 })
    expect(Grading.summarize(marks).score).toBe(Math.round((100 * (0.7 + 0.7 + 1 + 1)) / 6))
  })

  it("leaves notes that are still to come as pending", () => {
    const marks = Grading.markTimed(score, [{ midi: 60, time: at(0) }], { ...options, now: at(1.2) })
    expect(kinds(marks)).toEqual(["good", "pending", "pending", "pending", "pending", "pending"])
    expect(marks.complete).toBe(false)
  })

  it("gives a note struck twice to the nearer beat, not to both", () => {
    const repeated = Score.make({ title: "t", beats: 4, right: "C4:q C4:q C4:q C4:q" })
    const heard = [{ midi: 60, time: at(0) }, { midi: 60, time: at(1) }, { midi: 60, time: at(3) }]
    expect(kinds(Grading.markTimed(repeated, heard, options))).toEqual(["good", "good", "missed", "good"])
  })

  it("can accept the right key in the wrong octave", () => {
    const heard = [{ midi: 72, time: at(0) }]
    expect(kinds(Grading.markTimed(score, heard, options))[0]).toBe("wrong")
    expect(kinds(Grading.markTimed(score, heard, { ...options, anyOctave: true }))[0]).toBe("good")
  })

  it("wants every key of a chord", () => {
    const chords = Score.make({ title: "t", beats: 4, right: "C4+E4:h D4:h", left: "C3:w" })
    const heard = [{ midi: 48, time: at(0) }, { midi: 60, time: at(0) }, { midi: 62, time: at(2) }]
    const marks = Grading.markTimed(chords, heard, options)
    expect(marks.byTarget.get("left:0:48")?.kind).toBe("good")
    expect(marks.byTarget.get("right:0:60")?.kind).toBe("good")
    expect(marks.byTarget.get("right:0:64")?.kind).toBe("missed")
    expect(marks.byTarget.get("right:1:62")?.kind).toBe("good")
  })
})

describe("marking note by note", () => {
  const score = Score.make({ title: "t", beats: 4, right: "C4:q D4:q D4:q E4:q" })
  const heard = (midis: ReadonlyArray<number>) => midis.map((midi, i) => ({ midi, time: i * 0.5 }))
  const kinds = (state: Grading.StepState) => [...state.marks.byTarget.values()].map((mark) => mark.kind)

  it("waits for each note in turn", () => {
    expect(kinds(Grading.markStep(score, []))).toEqual(["current", "pending", "pending", "pending"])
    expect(kinds(Grading.markStep(score, heard([60])))).toEqual(["good", "current", "pending", "pending"])
    const done = Grading.markStep(score, heard([60, 62, 62, 64]))
    expect(done.marks.complete).toBe(true)
    expect(Grading.summarize(done.marks).score).toBe(100)
  })

  it("counts wrong tries against the note", () => {
    const state = Grading.markStep(score, heard([60, 65, 67, 62]))
    expect(state.marks.byTarget.get("right:1:62")).toMatchObject({ kind: "retried", tries: 2 })
    expect(state.position).toBe(2)
  })

  it("does not take one key press for two notes", () => {
    const echoed = [{ midi: 60, time: 0 }, { midi: 62, time: 0.5 }, { midi: 62, time: 0.55 }]
    expect(Grading.markStep(score, echoed).position).toBe(2)
    expect(Grading.markStep(score, [...echoed, { midi: 62, time: 1.0 }]).position).toBe(3)
  })

  it("does not count the note just played as a mistake", () => {
    const state = Grading.markStep(score, heard([60, 60, 62]))
    expect(state.marks.byTarget.get("right:1:62")?.kind).toBe("good")
  })

  it("earns one star at most", () => {
    const summary = Grading.summarize(Grading.markStep(score, heard([60, 62, 62, 64])).marks)
    expect(Grading.starsFor(summary, { mode: "step", bpm: 60, targetBpm: 60 })).toBe(1)
  })
})

describe("the generator", () => {
  it("prints a fingering on the first note of each hand", () => {
    const score = Generator.generate(
      { beats: 4, bars: 4, right: { pool: ["C4", "D4", "E4"] }, left: { pool: ["A3", "B3", "C4"], home: "C4", thumb: "C4" }, maxLeap: 1, rhythms: ["q q h"], phrase: 1 },
      3
    )
    const first = (notes: ReadonlyArray<Score.Note>) => notes.find((note) => note.pitches.length > 0)
    expect(first(score.right)?.finger).toBe((first(score.right)?.pitches[0]?.step ?? 0) - 28 + 1)
    expect(first(score.left)?.finger).toBe(28 - (first(score.left)?.pitches[0]?.step ?? 0) + 1)
  })
})
