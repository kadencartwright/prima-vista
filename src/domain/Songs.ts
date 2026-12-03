/**
 * The pieces in the course. Every tune here is traditional or long out of
 * copyright; the short studies are written for this course.
 */
import type { Score } from "./Score.ts"
import { make } from "./Score.ts"

/** The same line an octave lower, for the left hand. */
const octaveDown = (line: string): string =>
  line.replace(/([A-G][#b]?)(\d)/g, (_match, name: string, octave: string) => `${name}${Number(octave) - 1}`)

const HOT_CROSS_BUNS = `E4:q@3 D4:q C4:h | E4:q D4:q C4:h |
  C4:q C4:q C4:q C4:q | D4:q D4:q D4:q D4:q | E4:q D4:q C4:h`

const AU_CLAIR = `C4:q@1 C4:q C4:q D4:q | E4:h D4:h | C4:q E4:q D4:q D4:q | C4:w |
  C4:q C4:q C4:q D4:q | E4:h D4:h | C4:q E4:q D4:q D4:q | C4:w`

const MARY = `E4:q@3 D4:q C4:q D4:q | E4:q E4:q E4:h | D4:q D4:q D4:h | E4:q G4:q G4:h |
  E4:q D4:q C4:q D4:q | E4:q E4:q E4:q E4:q | D4:q D4:q E4:q D4:q | C4:w`

const ODE_SIMPLE = `E4:q@3 E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | E4:h D4:h |
  E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | D4:h C4:h`

const ODE = `E4:q@3 E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | E4:q. D4:e D4:h |
  E4:q E4:q F4:q G4:q | G4:q F4:q E4:q D4:q | C4:q C4:q D4:q E4:q | D4:q. C4:e C4:h`

const LIGHTLY_ROW = `G4:q@5 E4:q E4:h | F4:q D4:q D4:h | C4:q D4:q E4:q F4:q | G4:q G4:q G4:h |
  G4:q E4:q E4:h | F4:q D4:q D4:h | C4:q E4:q G4:q G4:q | E4:q E4:q E4:h |
  D4:q D4:q D4:q D4:q | D4:q E4:q F4:h | E4:q E4:q E4:q E4:q | E4:q F4:q G4:h |
  G4:q E4:q E4:h | F4:q D4:q D4:h | C4:q E4:q G4:q G4:q | C4:w`

export const hotCrossBuns = make({ title: "Hot Cross Buns", beats: 4, right: HOT_CROSS_BUNS })
export const auClairDeLaLune = make({ title: "Au Clair de la Lune", beats: 4, right: AU_CLAIR })
export const maryHadALittleLamb = make({ title: "Mary Had a Little Lamb", beats: 4, right: MARY })
export const odeToJoySimple = make({ title: "Ode to Joy", beats: 4, right: ODE_SIMPLE })
export const lightlyRow = make({ title: "Lightly Row", beats: 4, right: LIGHTLY_ROW })

export const hotCrossBunsLeft = make({
  title: "Hot Cross Buns, left hand",
  beats: 4,
  left: octaveDown(HOT_CROSS_BUNS)
})
export const auClairDeLaLuneLeft = make({
  title: "Au Clair de la Lune, left hand",
  beats: 4,
  left: octaveDown(AU_CLAIR).replace("@1", "@5")
})
export const bassWalk = make({
  title: "Bass Walk",
  beats: 4,
  left: `C3:q@5 E3:q G3:h | F3:q D3:q E3:h | C3:q D3:q E3:q F3:q | G3:w |
    G3:q E3:q C3:h | D3:q F3:q E3:h | G3:q F3:q E3:q D3:q | C3:w`
})

export const whenTheSaints = make({
  title: "When the Saints Go Marching In",
  beats: 4,
  pickup: "h.",
  right: `C4:q@1 E4:q F4:q | G4:w | r:q C4:q E4:q F4:q | G4:w | r:q C4:q E4:q F4:q |
    G4:h E4:h | C4:h E4:h | D4:w | r:q E4:q E4:q D4:q |
    C4:h. C4:q | E4:h G4:h | G4:q F4:h. | r:h E4:q F4:q |
    G4:h E4:h | C4:h D4:h | C4:w`
})

export const littleWaltz = make({
  title: "Little Waltz",
  beats: 3,
  right: `E4:h@3 G4:q | F4:h D4:q | E4:q D4:q C4:q | D4:h. |
    E4:h G4:q | F4:h D4:q | E4:q F4:q D4:q | C4:h.`
})

export const jingleBells = make({
  title: "Jingle Bells",
  beats: 4,
  right: `E4:q@3 E4:q E4:h | E4:q E4:q E4:h | E4:q G4:q C4:q. D4:e | E4:w |
    F4:q F4:q F4:q. F4:e | F4:q E4:q E4:q E4:e E4:e | E4:q D4:q D4:q E4:q | D4:h G4:h |
    E4:q E4:q E4:h | E4:q E4:q E4:h | E4:q G4:q C4:q. D4:e | E4:w |
    F4:q F4:q F4:q. F4:e | F4:q E4:q E4:q E4:e E4:e | G4:q G4:q F4:q D4:q | C4:w`
})

export const goinHome = make({
  title: "Largo, from the New World Symphony",
  beats: 4,
  right: `E4:q.@3 G4:e G4:h | E4:q. D4:e C4:h | D4:q. E4:e G4:q. E4:e | D4:w |
    E4:q. G4:e G4:h | E4:q. D4:e C4:h | D4:q E4:q D4:q. C4:e | C4:w`
})

export const odeToJoy = make({ title: "Ode to Joy, as Beethoven wrote it", beats: 4, right: ODE })

export const goTellAuntRhody = make({
  title: "Go Tell Aunt Rhody",
  beats: 4,
  right: `E4:h@3 E4:q D4:q | C4:h C4:h | D4:h D4:q F4:q | E4:q D4:q C4:h |
    G4:h G4:q F4:q | E4:h E4:h | D4:q C4:q D4:q E4:q | C4:w`
})

export const goodKingWenceslas = make({
  title: "Good King Wenceslas",
  beats: 4,
  right: `C4:q@1 C4:q C4:q D4:q | C4:q C4:q r:h | r:w | C4:h C4:h |
    C4:q C4:q C4:q D4:q | C4:q C4:q r:h | r:w | C4:h C4:h`,
  left: `r:w | r:h G3:h@4 | A3:q G3:q A3:q B3:q | r:w |
    r:w | r:h G3:h | A3:q G3:q A3:q B3:q | r:w`
})

export const yankeeDoodle = make({
  title: "Yankee Doodle",
  beats: 4,
  right: `C4:q@1 C4:q D4:q E4:q | C4:q E4:q D4:q r:q | C4:q C4:q D4:q E4:q | C4:h r:h |
    C4:q C4:q D4:q E4:q | F4:q E4:q D4:q C4:q | r:w | C4:h C4:h`,
  left: `r:w | r:h. G3:q@4 | r:w | r:h B3:h |
    r:w | r:w | B3:q G3:q A3:q B3:q | r:w`
})

export const oldMacDonald = make({
  title: "Old MacDonald",
  beats: 4,
  right: `C4:q@1 C4:q C4:q r:q | r:w | E4:q E4:q D4:q D4:q | C4:h. r:q |
    C4:q C4:q C4:q r:q | r:w | E4:q E4:q D4:q D4:q | C4:w`,
  left: `r:h. G3:q@4 | A3:q A3:q G3:h | r:w | r:h. G3:q |
    r:h. G3:q | A3:q A3:q G3:h | r:w | r:w`
})

export const frereJacques = make({
  title: "Frère Jacques",
  beats: 4,
  right: `C4:q@1 D4:q E4:q C4:q | C4:q D4:q E4:q C4:q | E4:q F4:q G4:h | E4:q F4:q G4:h |
    G4:e A4:e G4:e F4:e E4:q C4:q | G4:e A4:e G4:e F4:e E4:q C4:q | C4:q r:q C4:h | C4:q r:q C4:h`,
  left: `r:w | r:w | r:w | r:w | r:w | r:w | r:q G3:q@4 r:h | r:q G3:q r:h`
})

export const twinkle = make({
  title: "Twinkle, Twinkle, Little Star",
  beats: 4,
  right: `C4:q@1 C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h |
    G4:q G4:q F4:q F4:q | E4:q E4:q D4:h | G4:q G4:q F4:q F4:q | E4:q E4:q D4:h |
    C4:q C4:q G4:q G4:q | A4:q A4:q G4:h | F4:q F4:q E4:q E4:q | D4:q D4:q C4:h`
})

export const longLongAgo = make({
  title: "Long, Long Ago",
  beats: 4,
  right: `C4:h@1 C4:q D4:q | E4:h E4:q F4:q | G4:h A4:q G4:q | E4:w |
    G4:h F4:q E4:q | D4:w | F4:h E4:q D4:q | C4:w`
})

export const ohSusanna = make({
  title: "Oh! Susanna",
  beats: 4,
  pickup: "q",
  right: `C4:e@1 D4:e | E4:q G4:q G4:q. A4:e | G4:q E4:q C4:q. D4:e | E4:q E4:q D4:q C4:q | D4:h. C4:e D4:e |
    E4:q G4:q G4:q. A4:e | G4:q E4:q C4:q. D4:e | E4:q E4:q D4:q D4:q | C4:h.`
})

const AURA_LEE = `D4:q@1 G4:q F#4:q G4:q | A4:q E4:q A4:h | G4:q F#4:q E4:q F#4:q | G4:w |
  D4:q G4:q F#4:q G4:q | A4:q E4:q A4:h | G4:q F#4:q E4:q F#4:q | G4:w`

export const auraLee = make({ title: "Aura Lee", beats: 4, key: 1, right: AURA_LEE })

export const amazingGrace = make({
  title: "Amazing Grace",
  beats: 3,
  key: 1,
  pickup: "q",
  right: `D4:q@1 | G4:h B4:e G4:e | B4:h A4:q | G4:h E4:q | D4:h D4:q |
    G4:h B4:e G4:e | B4:h A4:q | D5:h. | D5:h B4:q |
    D5:q. B4:e D5:e B4:e | G4:h D4:q | E4:q. G4:e G4:e E4:e | D4:h D4:q |
    G4:h B4:e G4:e | B4:h A4:q | G4:h. | G4:h`
})

export const happyBirthday = make({
  title: "Happy Birthday",
  beats: 3,
  key: -1,
  pickup: "q",
  right: `C4:e@1 C4:e | D4:q C4:q F4:q | E4:h C4:e C4:e | D4:q C4:q G4:q | F4:h C4:e C4:e |
    C5:q A4:q F4:q | E4:q D4:q Bb4:e Bb4:e | A4:q F4:q G4:q | F4:h`
})

const MINUET_RIGHT = `D5:q@5 G4:e A4:e B4:e C5:e | D5:q G4:q G4:q | E5:q C5:e D5:e E5:e F#5:e | G5:q G4:q G4:q |
  C5:q D5:e C5:e B4:e A4:e | B4:q C5:e B4:e A4:e G4:e | F#4:q G4:e A4:e B4:e G4:e | A4:h. |
  D5:q G4:e A4:e B4:e C5:e | D5:q G4:q G4:q | E5:q C5:e D5:e E5:e F#5:e | G5:q G4:q G4:q |
  C5:q D5:e C5:e B4:e A4:e | B4:q C5:e B4:e A4:e G4:e | A4:q B4:e A4:e G4:e F#4:e | G4:h.`

export const minuetInG = make({ title: "Minuet in G", beats: 3, key: 1, right: MINUET_RIGHT })

export const odeToJoyTogether = make({
  title: "Ode to Joy, hands together",
  beats: 4,
  right: ODE_SIMPLE,
  left: `C3:w@5 | G3:w | C3:w | G3:w | C3:w | G3:w | C3:w | G3:h C3:h`
})

export const maryTogether = make({
  title: "Mary Had a Little Lamb, hands together",
  beats: 4,
  right: MARY,
  left: `C3:w@5 | C3:w | G3:w | C3:w | C3:w | C3:w | G3:w | C3:w`
})

export const lightlyRowTogether = make({
  title: "Lightly Row, hands together",
  beats: 4,
  right: LIGHTLY_ROW,
  left: `C3:w@5 | G3:w | C3:w | C3:w | C3:w | G3:w | C3:w | C3:w |
    G3:w | G3:w | C3:w | C3:w | C3:w | G3:w | C3:w | C3:w`
})

export const minuetInGTogether = make({
  title: "Minuet in G, hands together",
  beats: 3,
  key: 1,
  right: MINUET_RIGHT,
  left: `G3:h@5 A3:q | B3:h. | C4:h. | B3:h. | A3:h. | G3:h. | D4:q B3:q G3:q | D4:h. |
    G3:h A3:q | B3:h. | C4:h. | B3:h. | A3:h. | G3:h. | C4:q D4:q D3:q | G3:h.`
})

export const all: ReadonlyArray<Score> = [
  hotCrossBuns,
  auClairDeLaLune,
  maryHadALittleLamb,
  odeToJoySimple,
  lightlyRow,
  hotCrossBunsLeft,
  auClairDeLaLuneLeft,
  bassWalk,
  whenTheSaints,
  littleWaltz,
  jingleBells,
  goinHome,
  odeToJoy,
  goTellAuntRhody,
  goodKingWenceslas,
  yankeeDoodle,
  oldMacDonald,
  frereJacques,
  twinkle,
  longLongAgo,
  ohSusanna,
  auraLee,
  amazingGrace,
  happyBirthday,
  minuetInG,
  odeToJoyTogether,
  maryTogether,
  lightlyRowTogether,
  minuetInGTogether
]
