import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { marksOnPage, notesOnPage, openPage, openStage, playInTime, pressKey, type Stage } from "./browser.ts"

let stage: Stage

beforeAll(async () => {
  stage = await openStage()
})
afterAll(async () => {
  await stage.close()
})

describe("the course", () => {
  it("opens on the course and goes to the first lesson", async () => {
    const { context, errors, page } = await openPage(stage, "/")
    await expect(page.locator(".unit").count()).resolves.toBe(7)
    await page.getByRole("link", { name: "Start with Middle C" }).click()
    await page.waitForURL("**/lesson/1-1")
    expect(await page.locator("h1").textContent()).toBe("Middle C, D and E")
    expect(await page.title()).toBe("Middle C, D and E · Prima Vista")
    expect((await notesOnPage(page)).length).toBeGreaterThan(4)
    expect(errors).toEqual([])
    await context.close()
  })

  it("serves a lesson address directly, and says so when there is no such lesson", async () => {
    const { context, page } = await openPage(stage, "/lesson/4-7")
    expect(await page.locator("h1").textContent()).toBe("Frère Jacques")
    await page.goto(stage.url + "/lesson/99-1", { waitUntil: "networkidle" })
    expect(await page.locator("h1").textContent()).toBe("No such lesson")
    await context.close()
  })
})

describe("note by note, on the on-screen keys", () => {
  it("marks each note, gives one star and remembers it", async () => {
    const { context, errors, page } = await openPage(stage, "/lesson/1-1")
    await page.getByRole("button", { name: "On-screen keys" }).click()
    await page.getByRole("button", { name: "Start", exact: true }).click()
    const notes = await notesOnPage(page)
    for (const keys of notes) {
      for (const midi of keys) await pressKey(page, midi)
      await page.waitForTimeout(140)
    }
    await page.locator(".result").waitFor()
    expect(await page.locator(".result-number").textContent()).toBe("100")
    expect(await page.locator(".result-stars").getAttribute("aria-label")).toBe("1 of 3 stars")
    expect(new Set(await marksOnPage(page))).toEqual(new Set(["good"]))

    // The star is on the course page, and still there after a reload.
    await page.getByRole("link", { name: "Course" }).first().click()
    await page.waitForURL(stage.url + "/")
    const card = page.locator('.lesson-card[href="/lesson/1-1"] .lesson-stars')
    expect(await card.getAttribute("aria-label")).toBe("1 of 3 stars")
    await page.reload({ waitUntil: "networkidle" })
    expect(await card.getAttribute("aria-label")).toBe("1 of 3 stars")
    expect(errors).toEqual([])
    await context.close()
  })

  it("waits on a wrong key and shows where it was", async () => {
    const { context, page } = await openPage(stage, "/lesson/1-1")
    await page.getByRole("button", { name: "On-screen keys" }).click()
    await page.getByRole("button", { name: "Start", exact: true }).click()
    const notes = await notesOnPage(page)
    const first = notes[0]![0]!
    await pressKey(page, first + 2)
    await page.waitForTimeout(200)
    // The page stays on the note and puts a cross where the wrong key is written.
    expect((await marksOnPage(page)).slice(0, 2)).toEqual(["current", "pending"])
    expect(await page.locator(".stage .sheet .ghost").count()).toBe(1)
    await pressKey(page, first)
    await page.waitForTimeout(200)
    expect((await marksOnPage(page))[0]).toBe("retried")
    expect(await page.locator(".stage .sheet .ghost").count()).toBe(0)
    await context.close()
  })
})

describe("in time with the metronome", () => {
  it("gives three stars for every note on the beat at the lesson's tempo", async () => {
    const { context, errors, page } = await openPage(stage, "/lesson/1-1")
    await page.getByRole("button", { name: "On-screen keys" }).click()
    await page.getByRole("button", { name: "In time" }).click()
    await page.getByRole("button", { name: "Start", exact: true }).click()
    await playInTime(page, "keys")
    await page.locator(".result").waitFor()
    expect(new Set(await marksOnPage(page))).toEqual(new Set(["good"]))
    expect(await page.locator(".result-number").textContent()).toBe("100")
    expect(await page.locator(".result-stars").getAttribute("aria-label")).toBe("3 of 3 stars")
    expect(errors).toEqual([])
    await context.close()
  })

  it("marks a note that was never played as missed", async () => {
    const { context, page } = await openPage(stage, "/lesson/1-1")
    await page.getByRole("button", { name: "On-screen keys" }).click()
    await page.getByRole("button", { name: "In time" }).click()
    await page.getByRole("button", { name: "Faster" }).click({ clickCount: 10 })
    await page.getByRole("button", { name: "Start", exact: true }).click()
    await playInTime(page, "keys", [2])
    await page.locator(".result").waitFor()
    const marks = await marksOnPage(page)
    expect(marks[2]).toBe("missed")
    expect(marks.filter((mark) => mark === "good").length).toBe(marks.length - 1)
    await context.close()
  })
})

describe("through the microphone", () => {
  it("hears each note of a lesson played note by note", async () => {
    const { context, errors, page } = await openPage(stage, "/lesson/1-2", { microphone: "fake" })
    await page.getByRole("button", { name: "Start", exact: true }).click()
    await page.locator(".meter").waitFor()
    const notes = await notesOnPage(page)
    for (let i = 0; i < notes.length; i++) {
      for (const midi of notes[i]!) await page.evaluate((key) => (window as any).__strike(key), midi)
      await page.waitForFunction(
        (index) =>
          [...document.querySelectorAll<SVGGElement>(".stage .sheet g.note")]
            .filter((note) => note.dataset["keys"] !== "")[index]?.dataset["mark"] === "good",
        i,
        { timeout: 5000 }
      )
      await page.waitForTimeout(250)
    }
    await page.locator(".result").waitFor()
    expect(await page.locator(".result-number").textContent()).toBe("100")
    expect(errors).toEqual([])
    await context.close()
  })

  it("hears two notes struck together, and waits for both", async () => {
    const { context, errors, page } = await openPage(stage, "/lesson/7-2", { microphone: "fake" })
    expect(await page.locator(".practice .hint").first().textContent()).toContain("Hands together")
    await page.getByRole("button", { name: "Start", exact: true }).click()
    await page.locator(".meter").waitFor()
    await page.waitForTimeout(300)
    const notes = await notesOnPage(page)
    const chord = notes.findIndex((keys) => keys.length === 2)
    expect(chord).toBeGreaterThanOrEqual(0)
    const markAt = (index: number) =>
      page.evaluate(
        (i) =>
          [...document.querySelectorAll<SVGGElement>(".stage .sheet g.note")]
            .filter((note) => note.dataset["keys"] !== "")[i]?.dataset["mark"],
        index
      )
    for (let i = 0; i < notes.length; i++) {
      const keys = notes[i]!
      if (i === chord) {
        // One note of the two is not enough.
        await page.evaluate((key) => (window as any).__strike(key), keys[0]!)
        await page.waitForTimeout(700)
        expect(await markAt(i)).toBe("current")
      }
      await page.evaluate((all) => all.forEach((key) => (window as any).__strike(key)), keys)
      await page.waitForFunction(
        (index) =>
          [...document.querySelectorAll<SVGGElement>(".stage .sheet g.note")]
            .filter((note) => note.dataset["keys"] !== "")[index]?.dataset["mark"] === "good",
        i,
        { timeout: 5000 }
      )
      await page.waitForTimeout(600)
    }
    await page.locator(".result").waitFor()
    expect(await page.locator(".result-number").textContent()).toBe("100")
    expect(errors).toEqual([])
    await context.close()
  })

  it("grades a lesson played in time", async () => {
    const { context, errors, page } = await openPage(stage, "/lesson/1-1", { microphone: "fake" })
    await page.getByRole("button", { name: "In time" }).click()
    await page.getByRole("button", { name: "Start", exact: true }).click()
    await playInTime(page, "microphone")
    await page.locator(".result").waitFor()
    const marks = await marksOnPage(page)
    // Every note is heard as the right key, and close enough to the beat.
    expect(marks.filter((mark) => mark === "wrong" || mark === "missed")).toEqual([])
    expect(Number(await page.locator(".result-number").textContent())).toBeGreaterThanOrEqual(70)
    expect(errors).toEqual([])
    await context.close()
  })

  it("says what to do when the microphone is refused", async () => {
    const { context, page } = await openPage(stage, "/lesson/1-1", { microphone: "denied" })
    await page.getByRole("button", { name: "Start", exact: true }).click()
    const problem = page.getByRole("alert")
    await problem.waitFor()
    expect(await problem.textContent()).toContain("not allowed")
    expect(await page.getByRole("button", { name: "Start", exact: true }).count()).toBe(1)
    await context.close()
  })

  it("names the note being played in the microphone check", async () => {
    const { context, page } = await openPage(stage, "/settings", { microphone: "fake" })
    await page.getByRole("button", { name: "Check the microphone" }).click()
    await page.getByText("Play a note.").first().waitFor()
    await page.evaluate(() => (window as any).__strike(69, 1.5))
    await page.getByText("A4, in tune").waitFor({ timeout: 5000 })
    await context.close()
  })
})
