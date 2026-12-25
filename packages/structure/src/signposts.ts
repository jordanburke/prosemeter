/**
 * signposts — how much of a reply a reader can find their way into: the share of its words that sit
 * under a heading, open with a bold lead, or are set out as a list.
 *
 * Every other dimension reads the words and none reads the layout, so two replies with the same
 * words scored the same whether or not a reader could find their way in. In side-by-side picks of
 * same-words replies, one reader chose the list over the paragraph, the bold-lead bullets over
 * plain bullets, and the headed version over the bare one, in 11 pairs out of 11. The score sided
 * with the reader on 2 of them (`fixtures/layout-pairs.json`).
 *
 * Each block earns credit for its words:
 *
 * - **1** under a heading, up to the next heading. An opening `#` title does not count: it names
 *   the whole reply, not a part of it.
 * - **1** with a bold lead: bold text that opens a paragraph or list item and is followed by more
 *   text. A block that is bold from end to end is emphasis, not a lead.
 * - **0.5** for a plain list item. The bullet is a way in, and a weaker one than a lead that says
 *   what the item is about. Half is the midpoint, not a measured value.
 * - **0** for a bare paragraph, and for a blockquote.
 *
 * Front matter, code, raw HTML and tables are left out of the count: they are not prose.
 *
 * Coarse on purpose, like `document-balance`. It does not judge whether a signpost is any good, so
 * one heading over a wall of text earns full marks here; `paragraph-length` and `section-length`
 * are the guards for that. A reply under 30 words is skipped, the same floor `grade-band` uses.
 * Weighted only by `chat`: the default weight is 0, which leaves every other profile as it was.
 * Skipped for plaintext.
 */

import type { DimensionProvider, DimensionResult } from "@prosemeter/core"
import { ratio } from "@prosemeter/core"
import { None, Try } from "functype"
import type { ListItem, Paragraph, Root, RootContent } from "mdast"
import { toString as mdastToString } from "mdast-util-to-string"

import { lineFinding, PLAINTEXT_SKIP, skipped } from "./common"

const RULE = "signposts"

const MIN_WORDS = 30
const LIST_ITEM_CREDIT = 0.5

type Block = { readonly words: number; readonly credit: number; readonly line: number }

const wordCount = (text: string): number => text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length

/** Bold text that opens the paragraph and leaves words after it. */
const hasBoldLead = (paragraph: Paragraph | undefined): boolean => {
  const first = paragraph?.children[0]
  if (paragraph === undefined || first?.type !== "strong") return false
  return wordCount(mdastToString(paragraph)) > wordCount(mdastToString(first))
}

const leadParagraph = (item: ListItem): Paragraph | undefined => {
  const first = item.children[0]
  return first?.type === "paragraph" ? first : undefined
}

/** Blocks that are not prose to find a way into: front matter, code, markup, rules, and tables. */
const SILENT: ReadonlySet<string> = new Set(["code", "html", "yaml", "toml", "thematicBreak", "definition", "table"])

/** The reply's top-level blocks in reading order; a list gives one block per item. */
export const blocks = (mdast: Root): ReadonlyArray<Block> => {
  const out: Array<Block> = []
  let underHeading = false
  let opened = false
  mdast.children.forEach((node) => {
    if (SILENT.has(node.type)) return
    const first = !opened
    opened = true
    if (node.type === "heading") {
      if (!(first && node.depth === 1)) underHeading = true
      return
    }
    const parts: ReadonlyArray<{ node: RootContent | ListItem; lead: boolean; bare: number }> =
      node.type === "list"
        ? node.children.map((item) => ({ node: item, lead: hasBoldLead(leadParagraph(item)), bare: LIST_ITEM_CREDIT }))
        : [{ node, lead: node.type === "paragraph" && hasBoldLead(node), bare: 0 }]
    parts.forEach((part) => {
      const words = wordCount(mdastToString(part.node))
      const credit = underHeading || part.lead ? 1 : part.bare
      if (words > 0) out.push({ words, credit, line: part.node.position?.start.line ?? 0 })
    })
  })
  return out
}

export const signpostsProvider: DimensionProvider = {
  id: "signposts",
  defaultWeight: 0,
  evaluate: (doc, settings) =>
    Try((): DimensionResult => {
      const severity = settings.severities.get(RULE) ?? "info"
      if (doc.format === "plaintext") return skipped("signposts", settings.weight, PLAINTEXT_SKIP)
      if (severity === "off") return skipped("signposts", settings.weight, `rule "${RULE}" disabled`)

      const all = blocks(doc.mdast)
      const total = all.reduce((sum, b) => sum + b.words, 0)
      if (total < MIN_WORDS) {
        return skipped("signposts", settings.weight, `too short to need signposts (< ${MIN_WORDS} words)`)
      }

      const found = all.reduce((sum, b) => sum + b.words * b.credit, 0)
      const bare = all.filter((b) => b.credit === 0)
      const bareWords = bare.reduce((sum, b) => sum + b.words, 0)
      const first = bare[0]

      return {
        id: "signposts",
        score: ratio(found / total),
        weight: settings.weight,
        detail: `${bareWords} of ${total} words sit in bare paragraphs (${all.length} blocks)`,
        findings:
          first === undefined
            ? []
            : [
                lineFinding(
                  "signposts",
                  RULE,
                  severity,
                  `${bareWords} of ${total} words sit in paragraphs with no heading and no bold lead.`,
                  "Put a heading that restates the question over each part, or set the points out as a list with a bold lead on each.",
                  first.line,
                  "",
                ),
              ],
        skipped: None(),
      }
    }),
}
