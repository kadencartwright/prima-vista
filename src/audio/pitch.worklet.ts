/**
 * The audio-thread half of the detector. It runs the analyzer on the
 * microphone signal and posts one small message per frame, and one for each
 * watched key it hears struck.
 */
import type { Analyzer, DetectorMessage } from "./analyzer.ts"
import { makeAnalyzer } from "./analyzer.ts"

// The audio worklet's global scope, which TypeScript's DOM types leave out.
declare const sampleRate: number
declare const currentTime: number
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort
  abstract process(inputs: Array<Array<Float32Array>>): boolean
}
declare const registerProcessor: (
  name: string,
  processor: new (options?: { readonly processorOptions?: { readonly watch?: ReadonlyArray<number> } }) => AudioWorkletProcessor
) => void

class PitchProcessor extends AudioWorkletProcessor {
  private readonly analyzer: Analyzer
  private readonly post = (message: DetectorMessage) => this.port.postMessage(message)

  constructor(options?: { readonly processorOptions?: { readonly watch?: ReadonlyArray<number> } }) {
    super()
    this.analyzer = makeAnalyzer(sampleRate, options?.processorOptions?.watch ?? [])
  }

  process(inputs: Array<Array<Float32Array>>): boolean {
    const channel = inputs[0]?.[0]
    if (channel !== undefined) {
      this.analyzer.push(channel, currentTime, (frame) => this.post({ frame }), (note) => this.post({ note }))
    }
    return true
  }
}

registerProcessor("pitch", PitchProcessor)
