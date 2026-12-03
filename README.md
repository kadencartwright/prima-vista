# Prima Vista

A web app for learning to sight-read at the piano. It shows you a line of music, listens to you play it on a real piano through the microphone, and marks every note: right key or wrong, on the beat, early or late.

![A piece being played in time: notes turn green as they are played, a wrong key is crossed in red, a late note is amber](docs/playing.png)

## What it does

- **A course of 55 lessons in seven units**, from Middle C to two independent hands. Each drill teaches one new thing, then writes a fresh exercise every time you ask for one. Each unit ends in real tunes.
- **Listens through the microphone.** No MIDI cable. Works with an acoustic piano or a keyboard's speakers.
- **A metronome** with a count-in, a moving cursor and beat lamps. Its click is pitched above anything the listener hears as a note.
- **Two ways to practise.** *Note by note* waits for you, with no beat. *In time* runs with the metronome and marks your timing as well.
- **Stars.** Note by note earns at most one. In time earns one at 60 out of 100, two at 80, and three at 95 when played at the lesson's tempo. Progress is kept in your browser; there are no accounts.
- **On-screen keys**, for trying a lesson away from the piano.

| Unit | What it covers |
| --- | --- |
| 1. First notes | Treble clef, the five notes from Middle C, quarter, half, dotted half and whole notes |
| 2. The left hand | Bass clef, five notes from the C below Middle C |
| 3. Rhythm | Rests, three beats in a bar, eighth notes, dotted quarters, pickups |
| 4. The grand staff | Both clefs at once, the tune passing from hand to hand |
| 5. More of the keyboard | The rest of both staves, ledger lines, leaps of a fourth and fifth |
| 6. Sharps, flats and keys | Accidentals; G, F and D major |
| 7. Hands together | A held note under a tune, two notes in one hand, both hands moving |

## What it cannot do

Read this before trusting a mark.

- **It has not been tried on a real piano.** The listener is tested against a synthesized piano (decaying, slightly inharmonic partials, hammer noise, room noise, a metronome click, a weak low end, a piano a quarter of a semitone flat) and end to end in a browser with that sound fed through the real microphone path. Real rooms and real microphones will differ. *Settings → Microphone check* shows what the app hears.
- **Only the start of each note is marked**: which key, and when. How long you hold a note is not.
- **Hands together (unit 7) is checked differently.** One note at a time can be identified outright. Two notes at once cannot, so for those lessons the app listens for the notes on the page and tells you which it did not hear. It cannot tell you which wrong key you played. A note also passes if the key an octave or a twelfth below it is struck, since everything in the higher note is also in the lower one.
- **Very low notes** (below about the second C under Middle C) are beyond most laptop and phone microphones. *Any octave counts* in Settings works around that.
- **Use speakers quietly, or not at all, while the microphone is on.** "Hear it first" plays through the speakers, but the microphone is closed while it does.
- **Timing depends on a delay** between the sound and the microphone. It starts at 70 ms and is corrected from your own playing after each timed run. It can be set by hand in Settings.

## Run it

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm dev            # http://localhost:5173
```

The microphone only opens on `localhost` or over https.

```sh
pnpm test           # types, then the listener, the grading and the course
pnpm test:e2e       # builds, then plays lessons in headless Chromium
```

The end-to-end tests need Playwright's Chromium: `pnpm exec playwright-core install chromium`.

## Put it on Cloudflare

The app is a static site: a Cloudflare Worker serving assets, with no server code and nothing stored. It is described in [`src/stack.ts`](src/stack.ts) with [Alchemy](https://alchemy.run).

```sh
pnpm run deploy             # builds, uploads, prints the URL
pnpm run destroy            # takes it down again
```

Both use Alchemy's `default` sign-in profile and a stage named after you. To choose, pass them through: `pnpm run deploy --profile personal --stage production`. `pnpm alchemy profile list` shows the profiles on this machine, and `pnpm alchemy profile create` makes one.

`pnpm dev:cloudflare` runs the same stack locally in `workerd`, with its state on disk.

[`public/_headers`](public/_headers) sets a content security policy and allows the microphone for the site's own origin only.

## How it is built

Everything is [Effect](https://effect.website) 4. The interface is Effect UI (`effect/ui`): components with a model, messages and an update function, and side effects as Commands and Subscriptions backed by services.

```
src/
  domain/       Pure. No browser, no Effect runtime.
    Pitch.ts        pitches as written: staff position, alteration, key
    Score.ts        a piece: two hands, ticks, a small text notation for writing them
    Songs.ts        the tunes
    Generator.ts    writes a new exercise from a lesson's rules and a seed
    Curriculum.ts   the units and lessons
    Grading.ts      turns what was heard into marks, a score and stars
    Saved.ts        progress and settings
  audio/
    yin.ts          pitch of one note (the YIN algorithm)
    NoteTracker.ts  turns a stream of pitch frames into key strikes
    Verifier.ts     hears the start of each expected note under other notes
    analyzer.ts     runs both over incoming audio
    pitch.worklet.ts  the audio-thread wrapper
    AudioEngine.ts  the service: microphone, metronome, a small synthesizer
  engraving/
    layout.ts       draws a score: staves, clefs, notes, beams, rests
  components/     Sheet (the music, as SVG) and Keyboard
  pages/          CoursePage, LessonPage, SettingsPage
  services/       Storage (localStorage)
  App.ts, main.ts, routes.ts
  stack.ts        the Cloudflare deployment
```

Some choices worth knowing about:

- **One clock.** The metronome schedules its clicks on the audio clock, the listener stamps what it hears with the same clock, and the cursor is drawn from it. Whether a note was on the beat is a subtraction.
- **The page is a timeline.** Notes are spaced by time, not packed, so the cursor moves at a steady speed and is over each note exactly when it is due.
- **The music is drawn here**, not by a notation library: a layout function produces shapes, and the Sheet component draws them as SVG with the Bravura font. That keeps each note addressable, so it can be coloured as it is marked.
- **Exercises are generated from a seed**, so "Exercise 14" is the same exercise every time and a lesson never runs out.

## Licence

MIT. The Bravura font is under the SIL Open Font License. See [LICENSE](LICENSE).
