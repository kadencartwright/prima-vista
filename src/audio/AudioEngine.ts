/**
 * Everything that makes or hears sound: the microphone and its pitch
 * detector, the metronome, and a small synthesizer for playing an exercise
 * back.
 *
 * All of it runs on one clock, the audio context's. The metronome schedules
 * its clicks on that clock, the detector stamps what it hears with it, and
 * the page reads it for the cursor, so "was that note on the beat?" is a
 * subtraction.
 */
import { Context, Effect, Layer, Queue, Schema, Stream } from "effect"
import { frequencyOfMidi, midiOfFrequency } from "#domain/Pitch"
import type { DetectorMessage } from "./analyzer.ts"
import * as NoteTracker from "./NoteTracker.ts"
import workletUrl from "./pitch.worklet.ts?worker&url"

/** A key strike, from the microphone or the on-screen keyboard. */
export const Strike = Schema.Struct({
  midi: Schema.Number,
  /** Seconds on the audio clock. */
  time: Schema.Number
})
export type Strike = typeof Strike.Type

/** What the microphone hears right now, for the level meter and tuner. */
export const Level = Schema.Struct({
  /** 0 to 1. */
  level: Schema.Number,
  /** The key being heard, or null. */
  midi: Schema.NullOr(Schema.Number),
  /** How far the pitch is from that key, in hundredths of a semitone. */
  cents: Schema.Number
})
export type Level = typeof Level.Type

export const MicProblem = Schema.Literals(["denied", "missing", "unsupported", "failed"])
export type MicProblem = typeof MicProblem.Type

export class MicError extends Schema.TaggedError<MicError>()("MicError", {
  problem: MicProblem
}) {}

export interface ClockOptions {
  readonly bpm: number
  readonly beats: number
  /** Beats counted before the first barline. */
  readonly countIn: number
  /** Whether the clicks are audible. */
  readonly sound: boolean
}

export const Tone = Schema.Struct({
  midi: Schema.Number,
  /** Seconds after the start. */
  delay: Schema.Number,
  duration: Schema.Number
})
export type Tone = typeof Tone.Type

/** What the open microphone reports. */
export type MicEvent =
  /** The microphone is open and the detector is running. */
  | { readonly _tag: "Ready" }
  | { readonly _tag: "Strike"; readonly strike: Strike }
  | { readonly _tag: "Level"; readonly level: Level }

export interface Engine {
  /**
   * The microphone, open for as long as the stream runs: `Ready` once the
   * detector is listening, then key strikes as they are heard and the level
   * about fifteen times a second.
   *
   * With nothing to watch it follows a single line and reports whatever key
   * is struck. Given the keys of a piece where notes sound together, it
   * listens for those keys only: see `Verifier`.
   */
  readonly listen: (watch: ReadonlyArray<number>) => Stream.Stream<MicEvent, MicError>
  /**
   * The metronome, clicking for as long as the stream runs. Every animation
   * frame it reports the audio clock, and the time of the first barline,
   * which comes after the count-in.
   */
  readonly metronome: (options: ClockOptions) => Stream.Stream<{ readonly origin: number; readonly now: number }>
  readonly now: Effect.Effect<number>
  /**
   * Plays notes on the built-in piano, their delays counted from `at` on the
   * audio clock, or from now.
   */
  readonly play: (tones: ReadonlyArray<Tone>, at?: number) => Effect.Effect<number>
  /** Silences anything the built-in piano is playing. */
  readonly hush: Effect.Effect<void>
}

export class AudioEngine extends Context.Service<AudioEngine, Engine>()("prima-vista/AudioEngine") {}

const SCHEDULE_AHEAD = 0.15
const SCHEDULE_EVERY = 25

/**
 * The metronome's pitches sit above anything the detector listens for, so a
 * microphone that hears the click through the speakers does not hear a note.
 */
const CLICK_HZ = 2600
const ACCENT_HZ = 3400

const problemOf = (error: unknown): MicProblem => {
  const name = error instanceof DOMException ? error.name : ""
  if (name === "NotAllowedError" || name === "SecurityError") return "denied"
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing"
  return "failed"
}

/** The engine on the Web Audio API. */
export const layerBrowser: Layer.Layer<AudioEngine> = Layer.effect(
  AudioEngine,
  Effect.gen(function*() {
    let context: AudioContext | undefined
    let master: GainNode | undefined
    let workletLoaded: Promise<void> | undefined
    const voices = new Set<{ readonly stop: (at: number) => void }>()

    const audio = (): AudioContext => {
      if (context === undefined) {
        context = new AudioContext({ latencyHint: "interactive" })
        master = context.createGain()
        master.gain.value = 0.9
        master.connect(context.destination)
      }
      // Browsers start audio suspended until the page has been touched. Every
      // call here comes from a click, which is when they allow it to start.
      if (context.state === "suspended") void context.resume()
      return context
    }
    const output = (): GainNode => {
      audio()
      if (master === undefined) throw new Error("The audio context has no output")
      return master
    }

    /** Opens the microphone and runs the detector on it. Returns how to close it. */
    const open = async (watch: ReadonlyArray<number>, emit: (event: MicEvent) => void): Promise<() => void> => {
      if (navigator.mediaDevices?.getUserMedia === undefined || typeof AudioWorkletNode === "undefined") {
        throw new MicError({ problem: "unsupported" })
      }
      const ctx = audio()
      let stream: MediaStream
      try {
        // The processing browsers apply for calls (echo cancelling, noise
        // suppression, automatic gain) mangles a piano, so it is all off.
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
        })
      } catch (error) {
        throw new MicError({ problem: problemOf(error) })
      }
      try {
        // A processor can be registered once per audio context.
        workletLoaded ??= ctx.audioWorklet.addModule(workletUrl)
        await workletLoaded
        const source = ctx.createMediaStreamSource(stream)
        const detector = new AudioWorkletNode(ctx, "pitch", {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          processorOptions: { watch: [...watch] }
        })
        // The detector makes no sound, but a node has to lead to the output
        // for the browser to keep running it.
        const silent = ctx.createGain()
        silent.gain.value = 0
        source.connect(detector).connect(silent).connect(ctx.destination)

        let state = NoteTracker.initialState
        let frames = 0
        detector.port.onmessage = (event: MessageEvent<DetectorMessage>) => {
          if ("note" in event.data) {
            emit({ _tag: "Strike", strike: event.data.note })
            return
          }
          const frame = event.data.frame
          const [next, note] = NoteTracker.step(state, frame)
          state = next
          // While keys are watched, they are the only strikes reported.
          if (note !== null && watch.length === 0) emit({ _tag: "Strike", strike: note })
          if (++frames % 3 === 0) {
            const pitched = frame.clarity >= NoteTracker.defaultOptions.minClarity && frame.hz > 0 &&
              frame.rms >= NoteTracker.defaultOptions.minLevel
            const estimate = pitched ? midiOfFrequency(frame.hz) : null
            emit({
              _tag: "Level",
              level: {
                // A meter reads better on a curve: quiet playing still moves it.
                level: Math.min(1, Math.sqrt(frame.rms * 4)),
                midi: estimate?.midi ?? null,
                cents: estimate?.cents ?? 0
              }
            })
          }
        }
        return () => {
          detector.port.onmessage = null
          source.disconnect()
          detector.disconnect()
          silent.disconnect()
          for (const track of stream.getTracks()) track.stop()
        }
      } catch (error) {
        workletLoaded = undefined
        for (const track of stream.getTracks()) track.stop()
        throw error instanceof MicError ? error : new MicError({ problem: "failed" })
      }
    }

    const listen = (watch: ReadonlyArray<number>) => Stream.callback<MicEvent, MicError>((queue) =>
      Effect.gen(function*() {
        yield* Effect.acquireRelease(
          Effect.tryPromise({
            try: () => open(watch, (event) => Queue.offerUnsafe(queue, event)),
            catch: (error) => error instanceof MicError ? error : new MicError({ problem: "failed" })
          }),
          (close) => Effect.sync(close)
        )
        Queue.offerUnsafe(queue, { _tag: "Ready" })
      }), { bufferSize: 256, strategy: "sliding" })

    const click = (ctx: AudioContext, at: number, accent: boolean) => {
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.frequency.value = accent ? ACCENT_HZ : CLICK_HZ
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.32, at + 0.001)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.03)
      oscillator.connect(gain).connect(output())
      oscillator.start(at)
      oscillator.stop(at + 0.04)
    }

    const metronome = (options: ClockOptions) =>
      Stream.callback<{ readonly origin: number; readonly now: number }>((queue) =>
        Effect.acquireRelease(
          Effect.sync(() => {
            const ctx = audio()
            const beat = 60 / options.bpm
            const first = ctx.currentTime + 0.12
            const origin = first + options.countIn * beat
            let next = 0
            const schedule = () => {
              // Clicks are booked a little ahead on the audio clock, so a busy
              // page cannot make the beat late.
              while (first + next * beat < ctx.currentTime + SCHEDULE_AHEAD) {
                const fromBarline = next - options.countIn
                const accent = ((fromBarline % options.beats) + options.beats) % options.beats === 0
                if (options.sound) click(ctx, first + next * beat, accent)
                next++
              }
            }
            schedule()
            const timer = setInterval(schedule, SCHEDULE_EVERY)
            let frame = 0
            const tick = () => {
              Queue.offerUnsafe(queue, { origin, now: ctx.currentTime })
              frame = requestAnimationFrame(tick)
            }
            tick()
            return () => {
              clearInterval(timer)
              cancelAnimationFrame(frame)
            }
          }),
          (stop) => Effect.sync(stop)
        ), { bufferSize: 4, strategy: "sliding" })

    const voice = (ctx: AudioContext, midi: number, at: number, duration: number) => {
      const hz = frequencyOfMidi(midi)
      const gain = ctx.createGain()
      const filter = ctx.createBiquadFilter()
      filter.type = "lowpass"
      filter.frequency.value = Math.min(9000, hz * 6)
      const end = at + duration
      // A struck string: a fast attack, a quick drop, then a slow ring.
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.28, at + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.11, at + 0.18)
      gain.gain.exponentialRampToValueAtTime(0.04, Math.max(at + 0.2, end))
      gain.gain.exponentialRampToValueAtTime(0.0001, end + 0.12)
      const oscillators = [
        { type: "triangle" as const, ratio: 1, level: 1 },
        { type: "sine" as const, ratio: 2, level: 0.35 },
        { type: "sine" as const, ratio: 3, level: 0.12 }
      ].map((partial) => {
        const oscillator = ctx.createOscillator()
        const level = ctx.createGain()
        oscillator.type = partial.type
        oscillator.frequency.value = hz * partial.ratio
        level.gain.value = partial.level
        oscillator.connect(level).connect(filter)
        oscillator.start(at)
        oscillator.stop(end + 0.15)
        return oscillator
      })
      filter.connect(gain).connect(output())
      const handle = {
        stop: (when: number) => {
          gain.gain.cancelScheduledValues(when)
          gain.gain.setTargetAtTime(0, when, 0.015)
          for (const oscillator of oscillators) {
            try {
              oscillator.stop(when + 0.1)
            } catch {
              // Already stopped.
            }
          }
        }
      }
      voices.add(handle)
      oscillators[0]?.addEventListener("ended", () => voices.delete(handle))
    }

    const play = (tones: ReadonlyArray<Tone>, at?: number) =>
      Effect.sync(() => {
        const ctx = audio()
        const start = at ?? ctx.currentTime + 0.03
        for (const tone of tones) voice(ctx, tone.midi, start + tone.delay, tone.duration)
        return start
      })

    const hush = Effect.sync(() => {
      const at = context?.currentTime ?? 0
      for (const handle of voices) handle.stop(at)
      voices.clear()
    })

    // Browsers start audio suspended until the page has been touched, and
    // some only allow it to start from inside the touch itself.
    const unlock = () => {
      if (context?.state === "suspended") void context.resume()
    }
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        window.addEventListener("pointerdown", unlock, true)
        window.addEventListener("keydown", unlock, true)
      }),
      () =>
        Effect.sync(() => {
          window.removeEventListener("pointerdown", unlock, true)
          window.removeEventListener("keydown", unlock, true)
          void context?.close()
        })
    )

    return AudioEngine.of({
      listen,
      metronome,
      now: Effect.sync(() => audio().currentTime),
      play,
      hush
    })
  })
)
