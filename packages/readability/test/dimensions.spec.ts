import { parse } from "@prosemeter/core"
import type { DimensionResult, DimensionSettings, ParsedDocument, Severity } from "@prosemeter/core"
import { describe, expect, it } from "vitest"

import { gradeBandProvider } from "../src/grade-band"
import { sentenceSimplicityProvider } from "../src/sentence-simplicity"

const parseDoc = (raw: string): ParsedDocument =>
  parse(raw).fold(
    (err) => {
      throw new Error(`parse failed: ${err.kind}`)
    },
    (d) => d,
  )

const settings = (over: Partial<DimensionSettings> = {}): DimensionSettings => ({
  weight: 0.2,
  gradeBand: { lo: 8, hi: 12 },
  severities: new Map<string, Severity | "off">(),
  options: {},
  ...over,
})

const run = (provider: typeof gradeBandProvider, doc: ParsedDocument, s: DimensionSettings): DimensionResult =>
  provider.evaluate(doc, s).orThrow()

describe("grade-band", () => {
  it("skips documents shorter than 30 words", () => {
    const doc = parseDoc("# Hi\n\nToo short to score reliably here.\n")
    const result = run(gradeBandProvider, doc, settings())
    expect(result.skipped.isSome()).toBe(true)
    expect(result.findings).toHaveLength(0)
  })

  it("scores an in-band document near 1 and a dense one low", () => {
    const inBand = parseDoc(
      "# Guide\n\n" +
        "This tool reads your text and gives it a score. It also points out the parts that need work. " +
        "You can run it on any file. The output stays short so you can act on it quickly. It never guesses.\n",
    )
    const dense = parseDoc(
      "# Treatise\n\n" +
        "The epistemological ramifications of the aforementioned methodological framework necessitate " +
        "a comprehensive reconsideration of the underlying theoretical presuppositions insofar as the " +
        "multifaceted interdependencies engender profound reconceptualization of paradigmatic assumptions.\n",
    )
    const inBandScore = run(gradeBandProvider, inBand, settings()).score
    const denseScore = run(gradeBandProvider, dense, settings()).score
    expect(inBandScore).toBeGreaterThan(denseScore)
    expect(denseScore).toBeLessThan(0.5)
  })

  it("emits no findings (it is a document-level signal)", () => {
    const doc = parseDoc(
      "# Doc\n\nA reasonably sized paragraph of ordinary prose that carries enough words to be scored " +
        "by the readability formulas without tripping the short-document skip guard at all.\n",
    )
    expect(run(gradeBandProvider, doc, settings()).findings).toHaveLength(0)
  })
})

describe("sentence-simplicity", () => {
  const hardDoc =
    "# Doc\n\nShort and clear.\n\n" +
    "The epistemological ramifications of the aforementioned methodological framework necessitate a " +
    "comprehensive reconsideration of the underlying theoretical presuppositions insofar as the multifaceted " +
    "interdependencies engender a profound reconceptualization of paradigmatic assumptions.\n"

  it("flags exactly the hard sentence, with an actionable hint and location", () => {
    const doc = parseDoc(hardDoc)
    const result = run(sentenceSimplicityProvider, doc, settings({ weight: 0.1 }))
    expect(result.findings).toHaveLength(1)
    const [f] = result.findings
    expect(f?.rule).toBe("sentence-length")
    expect(f?.hint).toMatch(/^\d+ words, grade ~\d+ — split or simplify\.$/)
    expect(f?.excerpt.startsWith("The epistemological")).toBe(true)
    expect(f?.loc.isSome()).toBe(true)
    expect(
      f?.loc.fold(
        () => 0,
        (l) => l.line,
      ),
    ).toBeGreaterThan(1)
  })

  it("scores lower as more sentences are hard (density)", () => {
    const one = parseDoc(hardDoc)
    const two = parseDoc(hardDoc + "\n" + hardDoc.split("\n\n").slice(2).join("\n\n"))
    const s1 = run(sentenceSimplicityProvider, one, settings({ weight: 0.1 })).score
    const s2 = run(sentenceSimplicityProvider, two, settings({ weight: 0.1 })).score
    expect(s2).toBeLessThan(s1)
  })

  it("skips the dimension when its rule is turned off", () => {
    const doc = parseDoc(hardDoc)
    const off = settings({ weight: 0.1, severities: new Map<string, Severity | "off">([["sentence-length", "off"]]) })
    const result = run(sentenceSimplicityProvider, doc, off)
    expect(result.skipped.isSome()).toBe(true)
    expect(result.findings).toHaveLength(0)
  })
})

/**
 * The two sides of the band are not equally useful. Over 416 eval answers the ceiling caught 2
 * documents, both already deeply flagged by sentence-simplicity; the floor caught 26 that nothing
 * else caught. `direction` lets a profile keep the useful half.
 */
describe("grade-band direction", () => {
  const dense =
    "The instantiation of a heterogeneous configuration necessitates comprehensive " +
    "reconciliation of the underlying infrastructural dependencies, notwithstanding the " +
    "considerable computational overhead such reconciliation invariably introduces across " +
    "distributed deployment topologies of substantial architectural complexity indeed."
  const trivial =
    "The cat sat. The cat is big. The dog ran. It ate. They played. " +
    "It was fun. The sun was out. They went home. They ate. They slept. It was late."

  const at = (raw: string, options: Readonly<Record<string, unknown>> = {}) =>
    gradeBandProvider
      .evaluate(parseDoc(raw), {
        weight: 0.1,
        gradeBand: { lo: 7, hi: 12 },
        severities: new Map<string, Severity | "off">(),
        options,
      })
      .orThrow()

  it("penalizes both sides by default", () => {
    expect(at(dense).score).toBeLessThan(1)
    expect(at(trivial).score).toBeLessThan(1)
  })

  it("floor ignores prose that reads too hard and still catches prose that reads too simply", () => {
    expect(at(dense, { direction: "floor" }).score).toBe(1)
    expect(at(trivial, { direction: "floor" }).score).toBeLessThan(1)
  })

  it("ceiling is the mirror image", () => {
    expect(at(dense, { direction: "ceiling" }).score).toBeLessThan(1)
    expect(at(trivial, { direction: "ceiling" }).score).toBe(1)
  })

  it("reports which side is enforced", () => {
    expect(at(trivial, { direction: "floor" }).detail).toContain("floor 7")
    expect(at(dense).detail).toContain("band 7–12")
  })

  it("falls back to both on an unrecognized direction", () => {
    expect(at(dense, { direction: "sideways" }).score).toBeLessThan(1)
  })
})

/**
 * Every list item and heading counts as a sentence, so the same words read lower as a list than as
 * one serial sentence. `proseFloor` stops that counting as choppiness, and does nothing else.
 */
describe("grade-band proseFloor", () => {
  const list =
    "The team decided three things:\n\n- Ship the import tool on the 14th.\n" +
    "- Drop the CSV export from this release.\n- Have the docs lead own the migration guide.\n\nNothing else changed.\n"
  const paragraph =
    "The team decided three things. It will ship the import tool on the 14th, drop the CSV export " +
    "from this release, and have the docs lead own the migration guide. Nothing else changed.\n"
  const choppy =
    "The cat sat. The cat is big. The dog ran. It ate. They played. " +
    "It was fun. The sun was out. They went home. They ate. They slept. It was late.\n"
  const choppyList = `${choppy}\n- It ran.\n- It ate.\n`
  const dense =
    "The instantiation of a heterogeneous configuration necessitates comprehensive reconciliation:\n\n" +
    "- notwithstanding the considerable computational overhead such reconciliation invariably introduces\n" +
    "- across distributed deployment topologies of substantial architectural complexity indeed\n"

  const at = (raw: string, proseFloor: boolean) =>
    gradeBandProvider
      .evaluate(parseDoc(raw), {
        weight: 0.24,
        gradeBand: { lo: 7, hi: 12 },
        severities: new Map<string, Severity | "off">(),
        options: { proseFloor },
      })
      .orThrow()

  it("rates a list below the same words in a paragraph without it", () => {
    expect(at(list, false).score).toBeLessThan(at(paragraph, false).score - 0.2)
  })

  it("rates the two within a few points of each other with it", () => {
    expect(Math.abs(at(list, true).score - at(paragraph, true).score)).toBeLessThan(0.05)
    expect(at(list, true).detail).toContain("read as running prose")
  })

  it("leaves prose that is choppy without lists alone", () => {
    expect(at(choppy, true).score).toBe(at(choppy, false).score)
    expect(at(choppy, true).score).toBeLessThan(0.5)
  })

  it("never lifts a grade past the floor, so a list cannot buy full marks for choppy prose around it", () => {
    expect(at(choppyList, true).score).toBeLessThan(1)
  })

  it("gives nothing for a bullet in front of choppy prose", () => {
    expect(at(`- ${choppy}`, true).score).toBe(at(choppy, true).score)
    const bulleted = choppy
      .match(/(?:[^.]+\.\s*){1,4}/g)!
      .map((chunk) => `- ${chunk.trim()}`)
      .join("\n")
    expect(at(`${bulleted}\n`, true).score).toBeLessThan(0.5)
  })

  it("does not touch the hard side", () => {
    expect(at(dense, true).score).toBe(at(dense, false).score)
    expect(at(dense, true).score).toBeLessThan(1)
  })
})
