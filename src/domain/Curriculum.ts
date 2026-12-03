/**
 * The course: seven units that take a reader from Middle C to both hands
 * together. A lesson is either a drill, which writes a new exercise every
 * time, or a piece.
 */
import * as Generator from "./Generator.ts"
import type { Score } from "./Score.ts"
import * as Songs from "./Songs.ts"

export interface Lesson {
  readonly id: string
  readonly title: string
  /** One line for the course map. */
  readonly summary: string
  /** What is new, in a few short paragraphs. */
  readonly teach: ReadonlyArray<string>
  /** Notes to show on a labelled staff and keyboard before the lesson. */
  readonly notes: ReadonlyArray<string>
  /** The tempo to aim for, in beats a minute. */
  readonly tempo: number
  /** A drill's rules. More than one are taken in turn. */
  readonly specs: ReadonlyArray<Generator.Spec>
  /** A piece, instead of a drill. */
  readonly piece: Score | null
}

export interface Unit {
  readonly id: string
  readonly title: string
  readonly summary: string
  readonly lessons: ReadonlyArray<Lesson>
}

const drill = (
  id: string,
  title: string,
  summary: string,
  options: {
    readonly teach: ReadonlyArray<string>
    readonly notes?: ReadonlyArray<string>
    readonly tempo?: number
    readonly specs: ReadonlyArray<Generator.Spec>
  }
): Lesson => ({
  id,
  title,
  summary,
  teach: options.teach,
  notes: options.notes ?? [],
  tempo: options.tempo ?? 66,
  specs: options.specs,
  piece: null
})

const piece = (id: string, score: Score, tempo: number, teach: ReadonlyArray<string> = []): Lesson => ({
  id,
  title: score.title,
  summary: "A piece to read through.",
  teach,
  notes: [],
  tempo,
  specs: [],
  piece: score
})

const RIGHT_C = ["C4", "D4", "E4", "F4", "G4"]
const LEFT_C = ["C3", "D3", "E3", "F3", "G3"]
const LEFT_MIDDLE = ["F3", "G3", "A3", "B3", "C4"]

const QUARTERS_AND_HALVES = ["q q q q", "q q h", "h q q", "h h", "q h q"]
const WITH_WHOLES = [...QUARTERS_AND_HALVES, "w", "h. q"]
const WITH_RESTS = ["q rq q q", "q q rq q", "h rq q", "rq q h", "q q rh", "h rh", ...QUARTERS_AND_HALVES]
const THREE_FOUR = ["q q q", "h q", "q h", "h.", "q q q"]
const WITH_EIGHTHS = ["e e q q q", "q e e q q", "q q e e q", "e e e e h", "q e e h", "e e q h", "q q h", "h q q"]
const WITH_DOTS = ["q. e q q", "q. e h", "q q q. e", "h q. e", "q. e q. e", "e e q q q", "q q h"]
const EVERYTHING = [...WITH_EIGHTHS, ...WITH_DOTS, "q rq q q", "h. q", "w"]

export const units: ReadonlyArray<Unit> = [
  {
    id: "1",
    title: "First notes",
    summary: "Right hand, treble clef, five notes from Middle C.",
    lessons: [
      drill("1-1", "Middle C, D and E", "Three notes, one beat or two.", {
        teach: [
          "Music is written on a staff of five lines. The sign at the left is the treble clef, which marks the notes for your right hand.",
          "Middle C sits just below the staff on a short line of its own. D hangs under the bottom line, and E sits on the bottom line. Each step up the staff is the next white key to the right.",
          "A filled note with a stem lasts one beat. A hollow note with a stem lasts two. Put your right thumb on Middle C and count four beats to each bar."
        ],
        notes: ["C4", "D4", "E4"],
        tempo: 60,
        specs: [{
          beats: 4,
          bars: 4,
          right: { pool: ["C4", "D4", "E4"] },
          maxLeap: 1,
          rhythms: QUARTERS_AND_HALVES,
          endings: ["h h", "q q h"]
        }]
      }),
      drill("1-2", "F and G", "The whole hand: five fingers, five notes.", {
        teach: [
          "F sits in the first space and G on the second line. The treble clef curls around that line, which is why it is also called the G clef.",
          "Keep one finger over each key from C to G and try not to look down. Read the shape of the line: up, down, or the same."
        ],
        notes: ["F4", "G4"],
        tempo: 60,
        specs: [{
          beats: 4,
          bars: 4,
          right: { pool: RIGHT_C, focus: ["F4", "G4"] },
          maxLeap: 1,
          rhythms: QUARTERS_AND_HALVES,
          endings: ["h h", "q q h"]
        }]
      }),
      drill("1-3", "Steps and skips", "Line to line, space to space.", {
        teach: [
          "From a line to the very next space is a step: the next key along. From a line to the next line, or a space to the next space, is a skip: you miss out a key and a finger.",
          "Good readers do not name every note. They read the first one, then follow the distances."
        ],
        tempo: 63,
        specs: [{ beats: 4, bars: 4, right: { pool: RIGHT_C }, maxLeap: 2, rhythms: QUARTERS_AND_HALVES }]
      }),
      drill("1-4", "Longer lines", "Whole notes, dotted halves, and eight bars at a time.", {
        teach: [
          "A hollow note with no stem is a whole note: hold it for four beats. A dot after a note adds half its length again, so a dotted half note lasts three.",
          "These lines are twice as long. Keep your eyes moving ahead of your fingers, and keep going if you slip: the beat matters more than any one note."
        ],
        tempo: 66,
        specs: [{ beats: 4, bars: 8, right: { pool: RIGHT_C }, maxLeap: 2, rhythms: WITH_WHOLES }]
      }),
      piece("1-5", Songs.hotCrossBuns, 72),
      piece("1-6", Songs.auClairDeLaLune, 72),
      piece("1-7", Songs.maryHadALittleLamb, 76),
      piece("1-8", Songs.odeToJoySimple, 76),
      piece("1-9", Songs.lightlyRow, 80)
    ]
  },
  {
    id: "2",
    title: "The left hand",
    summary: "Bass clef, five notes from the C below Middle C.",
    lessons: [
      drill("2-1", "Bass C, D and E", "The bass clef and its first three notes.", {
        teach: [
          "The left hand reads the bass clef. Its two dots sit either side of the line for F, so it is also called the F clef.",
          "The same position on the staff is a different note in each clef. In the bass clef, the C an octave below Middle C sits in the second space, D on the middle line, and E in the third space.",
          "Put your left little finger on that C. Fingers are numbered from the thumb in both hands, so the little finger is 5."
        ],
        notes: ["C3", "D3", "E3"],
        tempo: 60,
        specs: [{
          beats: 4,
          bars: 4,
          left: { pool: ["C3", "D3", "E3"] },
          maxLeap: 1,
          rhythms: QUARTERS_AND_HALVES,
          endings: ["h h", "q q h"]
        }]
      }),
      drill("2-2", "Bass F and G", "Five fingers in the left hand.", {
        teach: [
          "F is on the fourth line, between the clef's two dots. G sits in the top space.",
          "Your thumb now rests on G. The hand mirrors the right: going up the staff runs from little finger to thumb."
        ],
        notes: ["F3", "G3"],
        tempo: 60,
        specs: [{
          beats: 4,
          bars: 4,
          left: { pool: LEFT_C, focus: ["F3", "G3"] },
          maxLeap: 1,
          rhythms: QUARTERS_AND_HALVES
        }]
      }),
      drill("2-3", "Skips in the bass", "Steps and skips, longer lines.", {
        teach: [
          "Steps and skips look the same in every clef: line to space is a step, line to line is a skip. Only the names of the notes have changed."
        ],
        tempo: 63,
        specs: [{ beats: 4, bars: 8, left: { pool: LEFT_C }, maxLeap: 2, rhythms: WITH_WHOLES }]
      }),
      piece("2-4", Songs.hotCrossBunsLeft, 72),
      piece("2-5", Songs.auClairDeLaLuneLeft, 72),
      piece("2-6", Songs.bassWalk, 76)
    ]
  },
  {
    id: "3",
    title: "Rhythm",
    summary: "Rests, three beats in a bar, eighth notes and dotted quarters.",
    lessons: [
      drill("3-1", "Rests", "Silence that lasts as long as a note.", {
        teach: [
          "A rest is a counted silence. The squiggle is a quarter rest, worth one beat. A small block sitting on the middle line is a half rest, worth two; one hanging from the line above is a whole rest, a full bar.",
          "Lift your hand for a rest and keep counting. The metronome does not stop for them."
        ],
        tempo: 66,
        specs: [
          { beats: 4, bars: 4, right: { pool: RIGHT_C }, maxLeap: 2, rhythms: WITH_RESTS },
          { beats: 4, bars: 4, left: { pool: LEFT_C }, maxLeap: 2, rhythms: WITH_RESTS }
        ]
      }),
      drill("3-2", "Three beats in a bar", "Waltz time.", {
        teach: [
          "The two numbers after the clef are the time signature. The top one is the number of beats in each bar. So far it has been four; now it is three.",
          "Count one, two, three, and lean a little on one. A dotted half note fills the bar."
        ],
        tempo: 72,
        specs: [
          { beats: 3, bars: 8, right: { pool: RIGHT_C }, maxLeap: 2, rhythms: THREE_FOUR },
          { beats: 3, bars: 8, left: { pool: LEFT_C }, maxLeap: 2, rhythms: THREE_FOUR }
        ]
      }),
      piece("3-3", Songs.littleWaltz, 84),
      drill("3-4", "Eighth notes", "Two notes to a beat.", {
        teach: [
          "Eighth notes are joined in pairs by a beam, and a pair fits into one beat. Count one-and, two-and: the second of each pair falls on the and, exactly between two clicks.",
          "Slow the metronome down if they feel rushed. Even is better than fast."
        ],
        tempo: 60,
        specs: [
          { beats: 4, bars: 4, right: { pool: RIGHT_C }, maxLeap: 1, rhythms: WITH_EIGHTHS },
          { beats: 4, bars: 4, left: { pool: LEFT_C }, maxLeap: 1, rhythms: WITH_EIGHTHS }
        ]
      }),
      drill("3-5", "Dotted quarter notes", "A long note and a short one.", {
        teach: [
          "A dotted quarter note lasts a beat and a half. It is almost always followed by a single eighth note, which has a flag in place of a beam. Together they fill two beats.",
          "Count one, two-and: hold through two, and play the eighth on the and."
        ],
        tempo: 60,
        specs: [
          { beats: 4, bars: 4, right: { pool: RIGHT_C }, maxLeap: 2, rhythms: WITH_DOTS },
          { beats: 4, bars: 4, left: { pool: LEFT_C }, maxLeap: 2, rhythms: WITH_DOTS }
        ]
      }),
      piece("3-6", Songs.goTellAuntRhody, 84),
      piece("3-7", Songs.whenTheSaints, 92, [
        "This tune starts before the first barline, on the second beat. Those three notes are a pickup: count one, then play on two."
      ]),
      piece("3-8", Songs.goinHome, 66),
      piece("3-9", Songs.odeToJoy, 84),
      piece("3-10", Songs.jingleBells, 92)
    ]
  },
  {
    id: "4",
    title: "The grand staff",
    summary: "Both clefs at once, the tune passing from hand to hand.",
    lessons: [
      drill("4-1", "Both thumbs on Middle C", "Notes just below Middle C, in the left hand.", {
        teach: [
          "Piano music joins the two staves with a brace into a grand staff: right hand on top, left hand below. Read it as one tall staff with Middle C on its short line in the middle.",
          "Middle C can be written in either clef. In the bass clef it sits on a short line above the staff, with B hanging on top of the staff's top line and A on that line.",
          "Rest both thumbs on Middle C. A bar that belongs to the other hand shows a whole rest."
        ],
        notes: ["A3", "B3", "C4"],
        tempo: 60,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: ["C4", "D4", "E4"] },
          left: { pool: ["A3", "B3", "C4"], home: "C4", thumb: "C4" },
          maxLeap: 1,
          rhythms: QUARTERS_AND_HALVES,
          phrase: 2
        }]
      }),
      drill("4-2", "Ten fingers around Middle C", "Nine notes, from bass F to treble G.", {
        teach: [
          "With both thumbs sharing Middle C your fingers cover nine notes in a row. In the left hand, G sits in the top space and F on the line the clef's dots mark.",
          "Watch for the bar where the tune changes hands, and look ahead to its first note."
        ],
        notes: ["F3", "G3"],
        tempo: 63,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: RIGHT_C },
          left: { pool: LEFT_MIDDLE, home: "C4", thumb: "C4", focus: ["F3", "G3"] },
          maxLeap: 2,
          rhythms: WITH_WHOLES,
          phrase: 2
        }]
      }),
      piece("4-3", Songs.goodKingWenceslas, 80),
      piece("4-4", Songs.oldMacDonald, 84),
      piece("4-5", Songs.yankeeDoodle, 84),
      drill("4-6", "Hands an octave apart", "Each hand in its own C position.", {
        teach: [
          "Move your left hand down to the C position from unit 2. The hands are now eight notes apart, and each has its own five notes.",
          "The tune now changes hands every bar, and uses every rhythm so far."
        ],
        tempo: 66,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: RIGHT_C },
          left: { pool: LEFT_C },
          maxLeap: 2,
          rhythms: [...WITH_RESTS, ...WITH_EIGHTHS],
          phrase: 1
        }]
      }),
      piece("4-7", Songs.frereJacques, 88)
    ]
  },
  {
    id: "5",
    title: "More of the keyboard",
    summary: "The rest of both staves, and bigger leaps.",
    lessons: [
      drill("5-1", "Up to A, B and C", "The right hand leaves its five notes.", {
        teach: [
          "Above G the staff carries on the same way: A in the second space, B on the middle line, and the next C in the third space.",
          "Five fingers no longer cover every note, so the hand has to move. Let it follow the line, and keep reading distances."
        ],
        notes: ["A4", "B4", "C5"],
        tempo: 63,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"], focus: ["A4", "B4", "C5"] },
          maxLeap: 2,
          rhythms: WITH_WHOLES
        }]
      }),
      piece("5-2", Songs.twinkle, 88),
      piece("5-3", Songs.longLongAgo, 84),
      drill("5-4", "The bottom of the bass staff", "Down to low G.", {
        teach: [
          "Below the C position the bass staff runs down to G on its bottom line, with A in the first space and B on the second line.",
          "A useful landmark: the lines of the bass staff, from the bottom, are G, B, D, F, A."
        ],
        notes: ["G2", "A2", "B2"],
        tempo: 63,
        specs: [{
          beats: 4,
          bars: 8,
          left: { pool: ["G2", "A2", "B2", "C3", "D3", "E3", "F3", "G3"], home: "C3", focus: ["G2", "A2", "B2"] },
          maxLeap: 2,
          rhythms: WITH_WHOLES
        }]
      }),
      drill("5-5", "The top of the treble staff", "Up to the G above the staff.", {
        teach: [
          "Above the third-space C: D on the fourth line, E in the top space, F on the top line, and G sitting on top of the staff.",
          "The lines of the treble staff, from the bottom, are E, G, B, D, F. The spaces spell FACE."
        ],
        notes: ["D5", "E5", "F5", "G5"],
        tempo: 63,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: ["G4", "A4", "B4", "C5", "D5", "E5", "F5", "G5"], home: "C5", focus: ["D5", "E5", "F5", "G5"] },
          maxLeap: 2,
          rhythms: WITH_WHOLES
        }]
      }),
      drill("5-6", "Bigger leaps", "Fourths and fifths, in either hand.", {
        teach: [
          "A fourth goes from a line to a space with one line between; a fifth goes line to line, skipping one line. Learn how they look and how wide they feel under the hand.",
          "A fifth is the stretch from thumb to little finger in a five-finger position."
        ],
        tempo: 66,
        specs: [
          {
            beats: 4,
            bars: 8,
            right: { pool: ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"] },
            maxLeap: 4,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          },
          {
            beats: 4,
            bars: 8,
            left: { pool: ["G2", "A2", "B2", "C3", "D3", "E3", "F3", "G3"], home: "C3" },
            maxLeap: 4,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          }
        ]
      }),
      piece("5-7", Songs.ohSusanna, 88, [
        "The two eighth notes before the first barline are a pickup: play them on the fourth beat."
      ]),
      drill("5-8", "The whole grand staff", "Everything so far, hand to hand.", {
        teach: [
          "Every note from low G to high G, in every rhythm you have met. Take a moment before you start: find the highest and lowest note in each hand, and the hardest bar."
        ],
        tempo: 66,
        specs: [{
          beats: 4,
          bars: 8,
          right: { pool: ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5", "D5", "E5"], home: "C4" },
          left: { pool: ["G2", "A2", "B2", "C3", "D3", "E3", "F3", "G3", "A3", "B3", "C4"], home: "C3" },
          maxLeap: 3,
          rhythms: EVERYTHING,
          phrase: 2
        }]
      })
    ]
  },
  {
    id: "6",
    title: "Sharps, flats and keys",
    summary: "The black keys, and key signatures up to two sharps.",
    lessons: [
      drill("6-1", "Sharps and flats", "A sign in front of a note moves it to a black key.", {
        teach: [
          "A sharp in front of a note moves it up to the very next key, usually the black key on its right. A flat moves it down to the key on its left.",
          "The sign lasts until the next barline: a later note on the same line in that bar is changed too. A natural sign cancels it."
        ],
        notes: ["F#4", "Bb4"],
        tempo: 60,
        specs: [
          { beats: 4, bars: 4, right: { pool: ["D4", "E4", "F#4", "G4", "A4"], home: "G4" }, maxLeap: 2, rhythms: QUARTERS_AND_HALVES },
          { beats: 4, bars: 4, right: { pool: ["F4", "G4", "A4", "Bb4", "C5"] }, maxLeap: 2, rhythms: QUARTERS_AND_HALVES },
          { beats: 4, bars: 4, left: { pool: ["D3", "E3", "F#3", "G3", "A3"], home: "G3" }, maxLeap: 2, rhythms: QUARTERS_AND_HALVES }
        ]
      }),
      drill("6-2", "G major", "One sharp, written once at the start.", {
        teach: [
          "When a piece uses the same sharp throughout, it is written once after the clef, as a key signature. A sharp on the F line means every F is F sharp, in every octave, with no sign in front of it.",
          "Check the key signature before you play, and find its black key under your hand."
        ],
        tempo: 66,
        specs: [
          {
            beats: 4,
            key: 1,
            bars: 8,
            right: { pool: ["D4", "E4", "F#4", "G4", "A4", "B4", "C5", "D5"], home: "G4", focus: ["F#4"] },
            maxLeap: 2,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          },
          {
            beats: 4,
            key: 1,
            bars: 8,
            left: { pool: ["G2", "A2", "B2", "C3", "D3", "E3", "F#3", "G3"], focus: ["F#3"] },
            maxLeap: 2,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          }
        ]
      }),
      piece("6-3", Songs.auraLee, 80),
      piece("6-4", Songs.amazingGrace, 80),
      drill("6-5", "F major", "One flat: every B is B flat.", {
        teach: [
          "A flat on the B line is the key signature of F major. Every B is played on the black key to its left.",
          "In the right hand, B flat falls under the fourth finger when the thumb is on F."
        ],
        tempo: 66,
        specs: [
          {
            beats: 4,
            key: -1,
            bars: 8,
            right: { pool: ["C4", "D4", "E4", "F4", "G4", "A4", "Bb4", "C5"], home: "F4", focus: ["Bb4"] },
            maxLeap: 2,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          },
          {
            beats: 4,
            key: -1,
            bars: 8,
            left: { pool: ["F2", "G2", "A2", "Bb2", "C3", "D3", "E3", "F3"], focus: ["Bb2"] },
            maxLeap: 2,
            rhythms: [...WITH_WHOLES, ...WITH_EIGHTHS]
          }
        ]
      }),
      piece("6-6", Songs.happyBirthday, 92),
      drill("6-7", "D major", "Two sharps: F and C.", {
        teach: [
          "Sharps join a key signature in a fixed order, F first and then C. Two sharps is D major: every F and every C is sharp.",
          "Accidentals can still appear in a piece with a key signature. Read the signature first, then the signs."
        ],
        tempo: 66,
        specs: [
          {
            beats: 4,
            key: 2,
            bars: 8,
            right: { pool: ["D4", "E4", "F#4", "G4", "A4", "B4", "C#5", "D5"], focus: ["F#4", "C#5"] },
            maxLeap: 2,
            rhythms: EVERYTHING
          },
          {
            beats: 3,
            key: 2,
            bars: 8,
            left: { pool: ["A2", "B2", "C#3", "D3", "E3", "F#3", "G3", "A3"], home: "D3", focus: ["F#3", "C#3"] },
            maxLeap: 2,
            rhythms: THREE_FOUR
          }
        ]
      }),
      piece("6-8", Songs.minuetInG, 84)
    ]
  },
  {
    id: "7",
    title: "Hands together",
    summary: "Two notes at once, then a tune over a bass line.",
    lessons: [
      drill("7-1", "A held note under the tune", "The left hand holds while the right hand moves.", {
        teach: [
          "When notes are lined up one above the other, they are played at the same moment. Here the left hand plays one long note at the start of each bar and holds it while the right hand plays the tune.",
          "Read from the bottom up at the start of each bar, then follow the right hand. Go slowly: this is the hardest step in the course."
        ],
        tempo: 54,
        specs: [{
          beats: 4,
          bars: 4,
          right: { pool: RIGHT_C },
          left: { pool: ["C3", "F3", "G3"] },
          maxLeap: 1,
          rhythms: ["q q q q", "q q h", "h q q", "h h"],
          texture: "drone"
        }]
      }),
      drill("7-2", "Two notes in one hand", "Thirds, one note stacked on another.", {
        teach: [
          "Two notes on one stem are played together with one hand. Stacked on neighbouring lines, or neighbouring spaces, they are a third: play them with fingers that have one finger between them."
        ],
        tempo: 56,
        specs: [
          { beats: 4, bars: 4, right: { pool: RIGHT_C }, maxLeap: 1, rhythms: ["h h", "q q h", "h q q"], doubleStops: 0.7 },
          { beats: 4, bars: 4, left: { pool: LEFT_C }, maxLeap: 1, rhythms: ["h h", "q q h", "h q q"], doubleStops: 0.7 }
        ]
      }),
      drill("7-3", "Hands moving together", "The same tune in both hands.", {
        teach: [
          "Both hands play the same notes an octave apart. The fingering is mirrored: when the right thumb plays, the left little finger does.",
          "Read the right hand and let the left hand follow its shape."
        ],
        tempo: 54,
        specs: [{
          beats: 4,
          bars: 4,
          right: { pool: RIGHT_C },
          left: { pool: LEFT_C },
          maxLeap: 1,
          rhythms: ["q q q q", "q q h", "h q q", "h h"],
          texture: "parallel"
        }]
      }),
      piece("7-4", Songs.maryTogether, 66),
      piece("7-5", Songs.odeToJoyTogether, 66),
      piece("7-6", Songs.lightlyRowTogether, 72),
      piece("7-7", Songs.minuetInGTogether, 66, [
        "The first piece in the course written for two independent hands. Learn each hand in turn before you put them together."
      ])
    ]
  }
]

export const lessons: ReadonlyArray<Lesson> = units.flatMap((unit) => unit.lessons)

export const findLesson = (id: string): Lesson | undefined => lessons.find((lesson) => lesson.id === id)

export const unitOf = (lessonId: string): Unit | undefined =>
  units.find((unit) => unit.lessons.some((lesson) => lesson.id === lessonId))

/** The lesson after this one, across units. */
export const nextLesson = (id: string): Lesson | undefined => {
  const index = lessons.findIndex((lesson) => lesson.id === id)
  return index < 0 ? undefined : lessons[index + 1]
}

/**
 * The exercise a lesson shows for a seed. A piece is always itself; a drill
 * takes its rules in turn and writes a new line from the seed.
 */
export const exerciseFor = (lesson: Lesson, seed: number): Score => {
  if (lesson.piece !== null) return lesson.piece
  const spec = lesson.specs[seed % lesson.specs.length]
  if (spec === undefined) throw new Error(`Lesson ${lesson.id} has nothing to play`)
  return Generator.generate(spec, seed, lesson.title)
}
