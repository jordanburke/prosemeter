---
"@prosemeter/core": minor
---

`chat` now reads layout. Scores on the `chat` profile change; every other profile scores as before.

**Changed**

- **New dimension `signposts`** (`@prosemeter/structure`). It scores the share of a reply's words a
  reader can find their way into: full credit under a heading or behind a bold lead, half for a
  plain list item, none for a bare paragraph. Default weight 0; `chat` weights it 0.06. Replies under
  30 words are skipped.
- **`grade-band` takes `proseFloor: true`**, and `chat` sets it. A grade below the band is re-read
  with headings left out and each list counted as one sentence, plus any sentence past the first
  inside an item and any item past the fifth, capped at the band floor. A list or a heading no
  longer counts as choppy writing. Choppy prose still does, with a bullet in front of each paragraph
  or as one long list with a bullet in front of each sentence. Two limits: the five is counted per
  list, so choppy sentences cut into several short lists still pass, and a real list of six or more
  short items gets only part of the lift.
- **`stats.running`** is new on every result: the prose counts behind that re-read.

**Why**

One reader picked blind between 11 pairs of replies with the same words and different layout, and
chose the list, the bold leads or the headings every time. The score sided with the reader on 2 of
the 11. It now sides on all 11 (`fixtures/layout-pairs.json`). The pairs are made-up and 30 to 60
words long, so they fix the direction of the effect, not its size.

**What moves**

Over the 596 answers in `eval/corpus`, the `chat` mean goes from 87.09 to 85.26. 424 answers lose 1
to 5 points, 75 gain, 97 stay. A `chat` baseline taken before this release is not comparable to one
taken after: re-take it.
