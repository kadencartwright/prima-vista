/**
 * What the end-to-end tests share: the built app on a local port, a browser,
 * and two ways of playing a lesson.
 */
import type { Browser, BrowserContext, Page } from "playwright-core"
import { chromium } from "playwright-core"
import type { PreviewServer } from "vite"
import { preview } from "vite"

export interface Stage {
  readonly url: string
  readonly browser: Browser
  readonly close: () => Promise<void>
}

export const openStage = async (): Promise<Stage> => {
  const server: PreviewServer = await preview({ preview: { port: 4390, strictPort: false, host: "127.0.0.1" } })
  const url = server.resolvedUrls?.local[0]
  if (url === undefined) throw new Error("The preview server has no address")
  const browser = await chromium.launch({
    args: ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream"]
  })
  return {
    url: url.replace(/\/$/, ""),
    browser,
    close: async () => {
      await browser.close()
      await new Promise<void>((resolve) => server.httpServer.close(() => resolve()))
    }
  }
}

/**
 * Replaces the microphone with a synthesizer the test plays: `__strike(midi)`
 * sounds a note with a few harmonics and a piano's decay. The sound goes down
 * the same path as a real microphone: `getUserMedia`, the audio worklet, the
 * pitch detector.
 */
const fakeMicrophone = () => {
  let context: AudioContext | undefined
  let bus: GainNode | undefined
  const ensure = () => {
    if (context === undefined) {
      context = new AudioContext()
      bus = context.createGain()
    }
    return { context, bus: bus! }
  }
  ;(window as any).__strike = (midi: number, seconds = 0.45) => {
    const { bus, context } = ensure()
    const at = context.currentTime + 0.004
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(0.5, at + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.06, at + seconds)
    envelope.gain.linearRampToValueAtTime(0, at + seconds + 0.04)
    envelope.connect(bus)
    for (const [ratio, level] of [[1, 1], [2, 0.5], [3, 0.3], [4, 0.15], [5, 0.08]] as const) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = hz * ratio
      gain.gain.value = level * 0.5
      oscillator.connect(gain).connect(envelope)
      oscillator.start(at)
      oscillator.stop(at + seconds + 0.05)
    }
  }
  navigator.mediaDevices.getUserMedia = async () => {
    const { bus, context } = ensure()
    // The app stops the tracks it is given, so each caller gets its own.
    const destination = context.createMediaStreamDestination()
    bus.connect(destination)
    return destination.stream
  }
}

const deniedMicrophone = () => {
  navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("Denied", "NotAllowedError"))
}

export const openPage = async (
  stage: Stage,
  path: string,
  options: { readonly microphone?: "fake" | "denied" } = {}
): Promise<{ readonly page: Page; readonly context: BrowserContext; readonly errors: Array<string> }> => {
  const context = await stage.browser.newContext({ viewport: { width: 1200, height: 900 } })
  if (options.microphone === "fake") await context.addInitScript(fakeMicrophone)
  if (options.microphone === "denied") await context.addInitScript(deniedMicrophone)
  const page = await context.newPage()
  const errors: Array<string> = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  await page.goto(stage.url + path, { waitUntil: "networkidle" })
  return { page, context, errors }
}

/** The keys of each note on the page, in the order they are played. */
export const notesOnPage = (page: Page): Promise<Array<Array<number>>> =>
  page.evaluate(() =>
    [...document.querySelectorAll<SVGGElement>(".stage .sheet g.note")]
      .filter((note) => note.dataset["keys"] !== "")
      .map((note) => {
        const [system, x] = (note.dataset["at"] ?? "0:0").split(":").map(Number)
        return { keys: (note.dataset["keys"] ?? "").split(" ").map(Number), system: system ?? 0, x: x ?? 0 }
      })
      .sort((a, b) => a.system - b.system || a.x - b.x)
      .map((note) => note.keys)
  )

export const marksOnPage = (page: Page): Promise<Array<string>> =>
  page.evaluate(() =>
    [...document.querySelectorAll<SVGGElement>(".stage .sheet g.note")]
      .filter((note) => note.dataset["keys"] !== "")
      .map((note) => note.dataset["mark"] ?? "")
  )

export const pressKey = (page: Page, midi: number): Promise<void> =>
  page.locator(`.keyboard.playable .key[data-midi="${midi}"]`).dispatchEvent("pointerdown")

/**
 * Plays the page in time: each note is struck as the cursor reaches it, on
 * the on-screen keys or through the fake microphone. Resolves when the last
 * note has been played.
 */
export const playInTime = (page: Page, how: "keys" | "microphone", skip: ReadonlyArray<number> = []): Promise<number> =>
  page.evaluate(
    ({ how, skip }) =>
      new Promise<number>((resolve) => {
        const sheet = document.querySelector<SVGSVGElement>(".stage .sheet")!
        const { height, width } = sheet.viewBox.baseVal
        const notes = [...sheet.querySelectorAll<SVGGElement>("g.note")]
          .filter((note) => note.dataset["keys"] !== "")
          .map((note) => {
            const [system, x] = (note.dataset["at"] ?? "0:0").split(":").map(Number)
            return { keys: (note.dataset["keys"] ?? "").split(" ").map(Number), system: system ?? 0, x: x ?? 0 }
          })
          .sort((a, b) => a.system - b.system || a.x - b.x)
        const systems = Math.max(...notes.map((note) => note.system)) + 1
        let next = 0
        const frame = () => {
          const cursor = document.querySelector<HTMLElement>(".stage .cursor")
          if (cursor !== null) {
            const x = (parseFloat(cursor.style.left) / 100) * width
            const system = Math.round((parseFloat(cursor.style.top) / 100) * height / (height / systems))
            for (;;) {
              const note = notes[next]
              if (note === undefined || system < note.system || (system === note.system && x <= note.x + 0.05)) break
              if (!skip.includes(next)) {
                for (const midi of note.keys) {
                  if (how === "microphone") (window as any).__strike(midi, 0.3)
                  else {
                    document.querySelector(`.keyboard.playable .key[data-midi="${midi}"]`)
                      ?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))
                  }
                }
              }
              next++
            }
          }
          if (next >= notes.length) resolve(next)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
    { how, skip: [...skip] }
  )
