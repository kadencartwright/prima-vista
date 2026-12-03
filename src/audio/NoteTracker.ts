/**
 * Turns a stream of pitch estimates into key strikes.
 *
 * The detector reports a pitch about fifty times a second. A key strike is
 * the start of a note, and there are two signs of one: the level jumps, and
 * the pitch settles on a key. The tracker needs the pitch to hold for a few
 * frames before it believes it, which filters out the click of a metronome
 * and the thump of a hammer, and it uses the jump in level to hear the same
 * key struck twice.
 */
import { midiOfFrequency } from "#domain/Pitch"

/** One analysis frame from the detector. */
export interface Frame {
  /** Seconds on the audio clock, at the end of the analysed window. */
  readonly time: number
  readonly hz: number
  readonly clarity: number
  /** Root mean square level of the window, 0 to 1. */
  readonly rms: number
}

export interface NoteOn {
  readonly midi: number
  /** Seconds on the audio clock when the key was struck. */
  readonly time: number
}

export interface TrackerOptions {
  /** Frames the pitch has to hold before it counts as a note. */
  readonly stableFrames: number
  /**
   * Frames a pitch has to hold when it could be an artefact of two notes
   * overlapping rather than a note of its own.
   */
  readonly phantomFrames: number
  /** The least clarity a frame needs to count as pitched. */
  readonly minClarity: number
  /** The quietest level that can be a note, whatever the room noise. */
  readonly minLevel: number
  /** How many times the room noise a note has to be. */
  readonly noiseRatio: number
  /** How many times louder than a moment ago counts as a strike. */
  readonly riseRatio: number
  /** The least time between two strikes, in seconds. */
  readonly refractory: number
  /** How long after a jump in level a note may still claim it, in seconds. */
  readonly riseMemory: number
  /** Seconds between a strike and the first frame that shows it. */
  readonly riseDelay: number
  /** Seconds between a strike and the first frame with a clear pitch. */
  readonly pitchDelay: number
  /** How long the pitch has to hold after a jump to be the same key again. */
  readonly restrikeDelay: number
  /** Frames without pitch before the note is taken to have ended. */
  readonly releaseFrames: number
  readonly lowestMidi: number
  readonly highestMidi: number
}

export const defaultOptions: TrackerOptions = {
  stableFrames: 3,
  phantomFrames: 9,
  minClarity: 0.8,
  minLevel: 0.004,
  noiseRatio: 4,
  riseRatio: 1.8,
  refractory: 0.1,
  riseMemory: 0.25,
  riseDelay: 0.02,
  pitchDelay: 0.045,
  restrikeDelay: 0.04,
  releaseFrames: 5,
  lowestMidi: 33,
  highestMidi: 96
}

export interface TrackerState {
  /** The key sounding now, or null. */
  readonly current: number | null
  /** The last key that sounded, kept after it ends. */
  readonly last: number | null
  /** The loudest the current note has been. */
  readonly peak: number
  readonly candidate: { readonly midi: number; readonly frames: number; readonly since: number } | null
  /** Levels of the last few frames, for spotting a jump. */
  readonly levels: ReadonlyArray<number>
  /** When the level last jumped, if no note has claimed it yet. */
  readonly rise: number | null
  /** A slowly rising estimate of the room's noise. */
  readonly noise: number
  readonly quietFrames: number
  /** When the last note was reported. */
  readonly reportedAt: number
}

export const initialState: TrackerState = {
  current: null,
  last: null,
  peak: 0,
  candidate: null,
  levels: [],
  rise: null,
  noise: 0.001,
  quietFrames: 0,
  reportedAt: -Infinity
}

// Intervals up to a pitch a detector slips to by mistake: the overtones of
// the note that is sounding.
const OVERTONES = new Set([12, 19, 24])

// Intervals down to a pitch that is not there at all. While one note rings
// into the next, the two together repeat at a lower pitch that both are
// overtones of: a fifth apart, they sound to the detector like the octave
// below the lower one.
const UNDERTONES = new Set([12, 19, 24, 28, 31, 34, 36])

/** Feeds one frame to the tracker. Returns the new state and any key struck. */
export const step = (
  state: TrackerState,
  frame: Frame,
  options: TrackerOptions = defaultOptions
): readonly [TrackerState, NoteOn | null] => {
  // The noise estimate drops at once to any quieter frame and creeps up
  // otherwise, so a long note cannot pass for the room.
  const noise = Math.max(0.0002, Math.min(frame.rms, state.noise * 1.003))
  const gate = Math.max(options.minLevel, noise * options.noiseRatio)
  const loud = frame.rms >= gate

  // A jump in level against the quietest of the last few frames.
  const floor = state.levels.length === 0 ? Infinity : Math.min(...state.levels)
  const jumped = loud && state.levels.length >= 1 && frame.rms > floor * options.riseRatio &&
    frame.time - state.reportedAt >= options.refractory
  let rise = jumped ? state.rise ?? frame.time : state.rise
  if (rise !== null && frame.time - rise > options.riseMemory) rise = null
  const levels = [...state.levels.slice(-3), frame.rms]

  const estimate = frame.hz > 0 ? midiOfFrequency(frame.hz) : null
  const pitched = loud && estimate !== null && frame.clarity >= options.minClarity &&
    estimate.midi >= options.lowestMidi && estimate.midi <= options.highestMidi

  if (!pitched || estimate === null) {
    const quietFrames = state.quietFrames + 1
    const ended = quietFrames >= options.releaseFrames
    return [{
      ...state,
      current: ended ? null : state.current,
      peak: ended ? 0 : state.peak,
      candidate: null,
      levels,
      rise,
      noise,
      quietFrames,
      reportedAt: state.reportedAt
    }, null]
  }

  const midi = estimate.midi
  const candidate = state.candidate !== null && state.candidate.midi === midi
    ? { ...state.candidate, frames: state.candidate.frames + 1 }
    : { midi, frames: 1, since: frame.time }
  const peak = Math.max(state.peak, midi === state.current ? frame.rms : 0)
  const base = { ...state, candidate, levels, rise, noise, quietFrames: 0, peak }

  const phantom = state.current !== null && UNDERTONES.has(state.current - midi)
  if (candidate.frames < (phantom ? options.phantomFrames : options.stableFrames)) return [base, null]

  const struck = rise !== null
  let isNote: boolean
  if (midi === state.current) {
    // The same key again needs a fresh jump in level, and the pitch has to
    // outlast it: the first frame of any new note still holds the old pitch.
    isNote = rise !== null && frame.time - rise >= options.restrikeDelay
  } else if (state.current === null) {
    // From silence: the tail of the last note fading in and out is not a note.
    isNote = struck || midi !== state.last
  } else {
    // A change of pitch with no jump: a soft legato note is real, but a slip
    // to a harmonic, or a pitch found in the last of a dying note, is not.
    isNote = struck || (!OVERTONES.has(midi - state.current) && frame.rms >= state.peak * 0.1)
  }

  if (!isNote) return [base, null]

  const time = rise !== null ? rise - options.riseDelay : candidate.since - options.pitchDelay
  return [{
    ...base,
    current: midi,
    last: midi,
    peak: frame.rms,
    // Start afresh, so the rest of this note's attack is not heard as another.
    levels: [],
    rise: null,
    reportedAt: frame.time
  }, { midi, time }]
}

/** Runs frames through the tracker and collects the key strikes. */
export const track = (frames: Iterable<Frame>, options: TrackerOptions = defaultOptions): ReadonlyArray<NoteOn> => {
  let state = initialState
  const notes: Array<NoteOn> = []
  for (const frame of frames) {
    const [next, note] = step(state, frame, options)
    state = next
    if (note !== null) notes.push(note)
  }
  return notes
}
