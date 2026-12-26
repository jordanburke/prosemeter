import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import type { DocumentFormat } from "@prosemeter/core"
import { describe, expect, it } from "vitest"

import { score } from "../src/index"

/**
 * Calibration regression guard. The k / kb / band constants across the scorer packages were tuned so
 * the golden corpus lands in intuitive ranges; these assertions freeze that so a future constant
 * change that breaks the ordering fails loudly. Absolute magnitudes are deliberately loose — the
 * relative ordering and the "a clean README scores well" floor are what matter.
 */

const scoreFixture = (name: string, profile: string, format: DocumentFormat): number => {
  const raw = readFileSync(fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url)), "utf8")
  return score(raw, { profile, format, target: name }).fold(
    (err) => {
      throw new Error(`score failed for ${name}: ${JSON.stringify(err)}`)
    },
    (r) => r.score,
  )
}

describe("golden corpus calibration", () => {
  const goodReadme = () => scoreFixture("good-readme.md", "readme", "markdown")
  const wallOfText = () => scoreFixture("wall-of-text.md", "readme", "markdown")
  const denseAcademic = () => scoreFixture("dense-academic.md", "academic", "markdown")
  const plaintext = () => scoreFixture("plaintext-sample.txt", "plain", "plaintext")

  it("scores a clean README well above the readme threshold", () => {
    expect(goodReadme()).toBeGreaterThanOrEqual(85)
  })

  it("scores clean prose highly", () => {
    expect(plaintext()).toBeGreaterThanOrEqual(70)
  })

  it("ranks the clean README above the poorly-written documents", () => {
    const good = goodReadme()
    expect(good).toBeGreaterThan(wallOfText())
    expect(good).toBeGreaterThan(denseAcademic())
  })

  it("keeps the wall-of-text clearly in the lower range", () => {
    expect(wallOfText()).toBeLessThan(70)
  })
})

/**
 * The `chat` profile exists to be a dependent variable: hold the task fixed, vary the instructions
 * given to an agent, and read the score. That only works if the profile separates registers well and
 * cannot be bought cheaply, so both properties are frozen here. The two chat fixtures are the same
 * answer to the same question written two ways, so the spread is attributable to register alone.
 */
describe("chat profile calibration", () => {
  const chatClear = () => scoreFixture("chat-clear.md", "chat", "markdown")
  const chatJargon = () => scoreFixture("chat-jargon.md", "chat", "markdown")
  const choppy = () => scoreFixture("choppy-simplistic.md", "chat", "markdown")

  it("scores a clear reply above the profile threshold of 75", () => {
    expect(chatClear()).toBeGreaterThanOrEqual(80)
  })

  it("separates the two registers by a wide margin", () => {
    expect(chatClear() - chatJargon()).toBeGreaterThan(30)
  })

  it("does not let telegraphic prose buy a passing score", () => {
    // The grade band floors at 7 as well as capping at 12, so chopping every sentence short lands
    // below the band and is penalized. Without this, "be concise" instructions would score as wins.
    expect(choppy()).toBeLessThan(75)
  })
})

/**
 * Same words, different layout. One reader picked blind between the two versions of each pair and
 * chose the laid-out one every time; before `signposts` and `proseFloor` the score sided with the
 * reader on 2 of the 11. The pairs are made-up and short, so this freezes the direction only.
 */
describe("chat profile reads layout", () => {
  type Pair = { readonly id: string; readonly form: string; readonly picked: string; readonly other: string }
  const pairs = (
    JSON.parse(
      readFileSync(fileURLToPath(new URL("../../../fixtures/layout-pairs.json", import.meta.url)), "utf8"),
    ) as { readonly pairs: ReadonlyArray<Pair> }
  ).pairs
  const chat = (raw: string, target: string): number =>
    score(raw, { profile: "chat", format: "markdown", target }).fold(
      (err) => {
        throw new Error(`score failed for ${target}: ${JSON.stringify(err)}`)
      },
      (r) => r.score,
    )

  it.each(pairs.map((p) => [p.form, p.id, p] as const))("sides with the reader on %s pair %s", (_form, id, pair) => {
    expect(chat(pair.picked, id)).toBeGreaterThan(chat(pair.other, id))
  })

  it("does not let a bullet in front of each paragraph buy a pass for telegraphic prose", () => {
    const raw = readFileSync(fileURLToPath(new URL("../../../fixtures/choppy-simplistic.md", import.meta.url)), "utf8")
    const bulleted = raw
      .split(/\n\s*\n/)
      .map((block) => (block.startsWith("#") ? block : `- ${block.replace(/\n/g, "\n  ")}`))
      .join("\n\n")
    expect(chat(bulleted, "choppy-bulleted")).toBeLessThan(75)
  })

  it("does not let a bullet in front of each sentence buy a pass either", () => {
    const raw = readFileSync(fileURLToPath(new URL("../../../fixtures/choppy-simplistic.md", import.meta.url)), "utf8")
    const sentences = raw
      .replace(/^#.*\n/, "")
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=\.) /)
    const bulleted = `# The Cat\n\n${sentences.map((s) => `- ${s}`).join("\n")}\n`
    expect(sentences.length).toBeGreaterThan(20)
    expect(chat(bulleted, "choppy-one-per-bullet")).toBeLessThan(75)
  })

  // The cost of the five-item cap, on record: no reader has picked between a long list and its
  // paragraph, so a real seven-item checklist gets only part of the lift a three-item list gets.
  it("lifts a list of seven short items only in part", () => {
    const steps = ["Run the full test suite.", "Read the change log.", "Bump the version.", "Tag the commit."]
    const more = ["Push the tag.", "Watch the publish run.", "Install it clean."]
    const reply = (items: ReadonlyArray<string>): string =>
      `Before the release, check each of these:\n\n${items.map((s) => `- ${s}`).join("\n")}\n\nTell the team when it is done.\n`
    const gradeBand = (text: string): number =>
      score(text, { profile: "chat", format: "markdown", target: "checklist" })
        .map((r) => r.dimensions.find((d) => d.id === "grade-band")?.score ?? -1)
        .orElse(-1)
    const five = gradeBand(reply([...steps, "Push the tag and watch the publish run, then install it clean."]))
    // Without the cap the two sit 0.02 apart; with it, 0.14.
    expect(five - gradeBand(reply([...steps, ...more]))).toBeGreaterThan(0.1)
  })

  it("scores the same pairs alike on a profile that does not read layout", () => {
    const bold = pairs.filter((p) => p.form === "bold")
    expect(bold.length).toBeGreaterThan(0)
    bold.forEach((p) => {
      const plain = (raw: string): number =>
        score(raw, { profile: "plain", format: "markdown" }).fold(
          () => -1,
          (r) => r.score,
        )
      expect(plain(p.picked)).toBe(plain(p.other))
    })
  })
})
