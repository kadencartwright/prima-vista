import { makeAnalyzer } from "#audio/analyzer"
import type { Frame, NoteOn } from "#audio/NoteTracker"
import { track } from "#audio/NoteTracker"

/** Feeds audio through the analyzer in the 128-sample blocks a browser uses. */
export const framesOf = (audio: Float32Array, sampleRate: number): ReadonlyArray<Frame> => {
  const analyzer = makeAnalyzer(sampleRate)
  const frames: Array<Frame> = []
  for (let offset = 0; offset < audio.length; offset += 128) {
    analyzer.push(audio.subarray(offset, offset + 128), offset / sampleRate, (frame) => frames.push(frame))
  }
  return frames
}

export const listen = (audio: Float32Array, sampleRate: number): ReadonlyArray<NoteOn> =>
  track(framesOf(audio, sampleRate))

/** Listens for the keys in `watch` under other notes, as the app does when hands play together. */
export const verify = (audio: Float32Array, sampleRate: number, watch: ReadonlyArray<number>): ReadonlyArray<NoteOn> => {
  const analyzer = makeAnalyzer(sampleRate, watch)
  const heard: Array<NoteOn> = []
  for (let offset = 0; offset < audio.length; offset += 128) {
    analyzer.push(audio.subarray(offset, offset + 128), offset / sampleRate, () => {}, (note) => heard.push(note))
  }
  return heard
}
