/**
 * Parse once, share everywhere.
 *
 *   raw string
 *     → remark-parse (+ remark-frontmatter, remark-gfm)   → mdast
 *     → mdast-util-to-nlcst (parse-english)                → nlcst (positions preserved)
 *     → prose plaintext + document stats
 *
 * Every scorer reads the resulting `ParsedDocument`, so trees and prose extraction are identical
 * across dimensions. Building the nlcst tree with `mdast-util-to-nlcst` (what the remark→retext
 * bridge uses internally) keeps every nlcst position mapped back to the original markdown source,
 * so findings report real `file:line:col` locations.
 */

import { Either } from "functype"
import type { Nodes as MdastNode, Root as MdastRoot } from "mdast"
import { toNlcst } from "mdast-util-to-nlcst"
import { toString as mdastToString } from "mdast-util-to-string"
import type { Nodes as NlcstNode, Root as NlcstRoot } from "nlcst"
import { toString as nlcstToString } from "nlcst-to-string"
import { ParseEnglish } from "parse-english"
import remarkFrontmatter from "remark-frontmatter"
import remarkGfm from "remark-gfm"
import remarkParse from "remark-parse"
import { syllable } from "syllable"
import { unified } from "unified"
import { SKIP, visit } from "unist-util-visit"
import { VFile } from "vfile"

import type { DocumentFormat, DocumentStats, ParsedDocument, ParseError } from "./types"

const markdownProcessor = unified().use(remarkParse).use(remarkFrontmatter, ["yaml", "toml"]).use(remarkGfm)

/** A capitalized word is treated as a likely proper noun and excluded from the complex-word count. */
const isLikelyProperNoun = (word: string): boolean => /^[A-Z]/.test(word)

const countLetters = (text: string): number => (text.match(/[A-Za-z0-9]/g) ?? []).length

type Span = { readonly start: number; readonly end: number }

const spanOf = (node: MdastNode): Span | undefined => {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  return start === undefined || end === undefined ? undefined : { start, end }
}

type LayoutSpans = {
  readonly headings: ReadonlyArray<Span>
  /** Top-level lists only: a nested list is part of the list that holds it. */
  readonly lists: ReadonlyArray<Span>
  /** Every list item at any depth, in document order, so a nested item follows the item that holds it. */
  readonly items: ReadonlyArray<Span>
}

/** Where the headings, lists and list items sit in the source, so nlcst nodes can be placed in them. */
const layoutSpans = (mdast: MdastRoot): LayoutSpans => {
  const headings: Array<Span> = []
  const lists: Array<Span> = []
  const items: Array<Span> = []
  visit(mdast, (node: MdastNode) => {
    if (node.type !== "heading" && node.type !== "list") return undefined
    const span = spanOf(node)
    if (span !== undefined) (node.type === "heading" ? headings : lists).push(span)
    if (node.type === "list") {
      visit(node, "listItem", (item: MdastNode) => {
        const itemSpan = spanOf(item)
        if (itemSpan !== undefined) items.push(itemSpan)
      })
    }
    return SKIP
  })
  return { headings, lists, items }
}

const holds = (span: Span, offset: number): boolean => offset >= span.start && offset < span.end

const indexIn = (spans: ReadonlyArray<Span>, offset: number | undefined): number =>
  offset === undefined ? -1 : spans.findIndex((s) => holds(s, offset))

/** The innermost span holding the offset: with spans in document order, that is the last match. */
const innermostIn = (spans: ReadonlyArray<Span>, offset: number | undefined): number =>
  offset === undefined ? -1 : spans.findLastIndex((s) => holds(s, offset))

/**
 * How many list items one serial sentence holds. Every list a reader picked in
 * `fixtures/layout-pairs.json` has three; five is as far as a sentence listing things reads as one.
 */
const SERIAL_ITEMS = 5

const proseStats = (
  mdast: MdastRoot,
  nlcst: NlcstRoot,
): Pick<
  DocumentStats,
  "words" | "sentences" | "paragraphs" | "characters" | "syllables" | "complexWords" | "running"
> => {
  const spans = layoutSpans(mdast)
  const acc = { words: 0, sentences: 0, paragraphs: 0, characters: 0, syllables: 0, complexWords: 0 }
  const running = { words: 0, sentences: 0, characters: 0, syllables: 0, complexWords: 0 }
  const itemsSeen = new Set<number>()
  const itemsOpened = new Map<number, number>()
  visit(nlcst, (node: NlcstNode) => {
    const offset = node.position?.start.offset
    if (node.type === "WordNode") {
      const text = nlcstToString(node)
      const syl = syllable(text)
      const complex = syl >= 3 && !isLikelyProperNoun(text) ? 1 : 0
      const characters = countLetters(text)
      acc.words += 1
      acc.syllables += syl
      acc.characters += characters
      acc.complexWords += complex
      if (indexIn(spans.headings, offset) === -1) {
        running.words += 1
        running.syllables += syl
        running.characters += characters
        running.complexWords += complex
      }
    } else if (node.type === "SentenceNode") {
      acc.sentences += 1
      if (indexIn(spans.headings, offset) !== -1) return
      const list = indexIn(spans.lists, offset)
      if (list === -1) {
        running.sentences += 1
        return
      }
      // A list is one serial sentence: each item's first sentence is a clause of it. Any further
      // sentence inside an item is prose like any other, so bulleting a paragraph changes nothing.
      // The serial sentence holds SERIAL_ITEMS items and no more: an item past that opens a sentence
      // of its own, so putting every sentence of a reply on its own bullet changes nothing either.
      const item = innermostIn(spans.items, offset)
      const opensItem = item !== -1 && !itemsSeen.has(item)
      if (!opensItem) {
        running.sentences += 1
        return
      }
      itemsSeen.add(item)
      const opened = itemsOpened.get(list) ?? 0
      itemsOpened.set(list, opened + 1)
      if (opened === 0 || opened >= SERIAL_ITEMS) running.sentences += 1
    } else if (node.type === "ParagraphNode") {
      acc.paragraphs += 1
    }
  })
  return { ...acc, running }
}

const structureStats = (mdast: MdastRoot): Pick<DocumentStats, "headings" | "codeBlocks" | "links" | "listItems"> => {
  const headings: Array<{ depth: number; text: string; line: number }> = []
  const acc = { codeBlocks: 0, links: 0, listItems: 0 }
  visit(mdast, (node: MdastNode) => {
    switch (node.type) {
      case "heading":
        headings.push({ depth: node.depth, text: mdastToString(node), line: node.position?.start.line ?? 0 })
        break
      case "code":
        acc.codeBlocks += 1
        break
      case "link":
      case "linkReference":
        acc.links += 1
        break
      case "listItem":
        acc.listItems += 1
        break
      default:
        break
    }
  })
  return { headings, ...acc }
}

const computeStats = (mdast: MdastRoot, nlcst: NlcstRoot): DocumentStats => ({
  ...proseStats(mdast, nlcst),
  ...structureStats(mdast),
})

/**
 * Parse raw text into a `ParsedDocument`. Empty/whitespace-only input and prose-free input are
 * distinct `Left` errors — never a vacuous full-marks score (they drive CLI exit code 2).
 */
export const parse = (raw: string, format?: DocumentFormat): Either<ParseError, ParsedDocument> => {
  if (raw.trim().length === 0) {
    return Either.left<ParseError, ParsedDocument>({ kind: "empty", message: "Input is empty or whitespace only." })
  }

  const file = new VFile({ value: raw })
  const mdast = markdownProcessor.parse(file) as MdastRoot
  const nlcst = toNlcst(mdast, file, ParseEnglish) as NlcstRoot
  const stats = computeStats(mdast, nlcst)

  if (stats.words === 0) {
    return Either.left<ParseError, ParsedDocument>({
      kind: "no-prose",
      message: "Document contains no analyzable prose (only code, front matter, or markup).",
    })
  }

  return Either.right<ParseError, ParsedDocument>({
    raw,
    format: format ?? "markdown",
    mdast,
    nlcst,
    plaintext: nlcstToString(nlcst),
    stats,
  })
}
