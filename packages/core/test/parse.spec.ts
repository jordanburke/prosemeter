import { describe, expect, it } from "vitest"

import { parse } from "../src/parse"
import type { ParseError, ParsedDocument } from "../src/types"

const doc = (raw: string): ParsedDocument =>
  parse(raw).fold(
    (err) => {
      throw new Error(`expected parse success, got ${err.kind}`)
    },
    (d) => d,
  )

const err = (raw: string): ParseError =>
  parse(raw).fold(
    (e) => e,
    () => {
      throw new Error("expected parse failure")
    },
  )

describe("parse", () => {
  it("counts prose and extracts structure", () => {
    const d = doc("# Title\n\nThis is a sentence with several words in it. And a second one here.\n")
    expect(d.stats.words).toBeGreaterThan(10)
    expect(d.stats.sentences).toBeGreaterThanOrEqual(2)
    expect(d.stats.headings).toHaveLength(1)
    expect(d.stats.headings[0]?.text).toBe("Title")
    expect(d.stats.headings[0]?.line).toBe(1)
  })

  it("excludes code blocks and URLs from prose but counts them in stats", () => {
    const d = doc(
      "Some real prose here about things.\n\n```js\nconst secret = 1\n```\n\nSee [docs](https://example.com/page).\n",
    )
    expect(d.stats.codeBlocks).toBe(1)
    expect(d.stats.links).toBe(1)
    expect(d.plaintext).not.toContain("secret")
    expect(d.plaintext).not.toContain("example.com")
    expect(d.plaintext).toContain("docs")
  })

  it("rejects empty and whitespace-only input", () => {
    expect(err("").kind).toBe("empty")
    expect(err("   \n\t  ").kind).toBe("empty")
  })

  it("rejects prose-free input distinctly", () => {
    expect(err("```js\nconst x = 1\n```").kind).toBe("no-prose")
  })

  it("is deterministic", () => {
    const raw = "# H\n\nRepeatable prose that should parse to the same stats every time.\n"
    expect(doc(raw).stats).toEqual(doc(raw).stats)
  })

  it("counts running prose with headings left out and each list as one sentence", () => {
    const d = doc(
      "## Is it safe?\n\nYes, it is safe. Do three things:\n\n- Back it up.\n- Stop it.\n  - And wait.\n\n- Note it.\n",
    )
    expect(d.stats.sentences).toBe(7)
    expect(d.stats.running.sentences).toBe(3)
    expect(d.stats.running.words).toBe(d.stats.words - 3)
  })

  it("counts every sentence past the first inside a list item", () => {
    const d = doc("- It ran. It ate. It slept.\n- It woke.\n  - It ran again. It ate again.\n")
    expect(d.stats.sentences).toBe(6)
    expect(d.stats.running.sentences).toBe(4)
  })

  it("holds five items in a list's one sentence and counts each item past that", () => {
    const items = (n: number): string => Array.from({ length: n }, (_, i) => `- Step ${i + 1} runs.`).join("\n")
    expect(doc(items(5)).stats.running.sentences).toBe(1)
    expect(doc(items(6)).stats.running.sentences).toBe(2)
    expect(doc(items(12)).stats.running.sentences).toBe(8)
    expect(doc(`${items(5)}\n\nThen wait.\n\n${items(5)}`).stats.running.sentences).toBe(3)
  })

  it("counts nested items toward the same list's five", () => {
    const d = doc("- One.\n  - Two.\n  - Three.\n- Four.\n- Five.\n- Six.\n- Seven.\n")
    expect(d.stats.running.sentences).toBe(3)
  })

  it("matches the plain counts when there is no layout", () => {
    const d = doc("One plain sentence here. Then another one follows it.\n")
    const { words, sentences, characters, syllables, complexWords } = d.stats
    expect(d.stats.running).toEqual({ words, sentences, characters, syllables, complexWords })
  })
})
