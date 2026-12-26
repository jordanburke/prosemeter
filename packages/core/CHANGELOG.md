# @prosemeter/core

## 0.6.0

### Minor Changes

- 5ca8bb0: `chat` now reads layout. Scores on the `chat` profile change; every other profile scores as before.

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

## 0.5.1

### Patch Changes

- b5401de: Re-release of 0.5.0. No code changes.

  `@prosemeter/style@0.5.0` reached npm in a staged state — its version metadata
  published but its tarball did not, so `registry.npmjs.org/@prosemeter/style/0.5.0`
  returned 200 while `style-0.5.0.tgz` returned 404. The other six packages
  published cleanly, which left `prosemeter@0.5.0` as `latest` and uninstallable:
  it requires `@prosemeter/style@^0.5.0`, and the only version satisfying that had
  no tarball.

  The publish workflow exited 0 and listed all seven packages as published, so
  nothing failed loudly. Re-running surfaced the real state:

      E409: Cannot publish over previously staged version "0.5.0"

  npm will not let a staged version be rewritten, so `@prosemeter/style@0.5.0` is
  permanently unusable and 0.5.0 cannot be repaired in place. 0.5.1 is the same
  tree published into version slots that are actually free.

  Everything described in 0.5.0's entry ships here: `grade-band` pools SMOG,
  Gunning Fog and Flesch-Kincaid rather than the median of all five,
  `GradeBreakdown.median` is renamed to `GradeBreakdown.pooledGrade`, and the
  finding detail reads "pooled grade" where it read "median grade". Read that
  entry for the measurements behind the change.

  **Do not install 0.5.0.** Use 0.5.1 or later.

## 0.5.0

### Minor Changes

- d181e8f: `grade-band` now pools SMOG, Gunning Fog and Flesch-Kincaid instead of taking the median of all
  five formulas. **Scores change for every document.**

  Measured against 4,724 human-rated CLEAR corpus excerpts, the median correlated −0.528 with human
  reading ease. This mean reaches −0.560, because Coleman-Liau (−0.479) and ARI (−0.497) are the
  weakest two and a median lets them pull the result down. Williams' test on the dependent
  correlations gives t = −14.09, so the improvement is not sampling noise. The composite's explained
  variance roughly doubles, from 5.4% to 10.4%, and `sentence-simplicity` — which shares the same
  pooled statistic per sentence — improves slightly, from 0.486 to 0.493.

  SMOG alone correlates better still (−0.575) and is deliberately not used on its own. Its constant
  floors it near grade 3.1, so it cannot express how extreme telegraphic prose is: on SMOG alone
  `choppy-simplistic.md` scored exactly at the `chat` threshold rather than below it. Flesch-Kincaid
  and Gunning Fog supply the low-end sensitivity that guard rail needs. Two tests now pin this.

  Coleman-Liau and ARI are still computed and still reported in the finding detail. They are only
  excluded from the pool.

  **Breaking for direct consumers of `@prosemeter/readability`:** `GradeBreakdown.median` is renamed
  to `GradeBreakdown.pooledGrade`, because it is no longer a median. The `grade-band` finding detail
  now reads `pooled grade 10.0 vs band 8–12` where it previously read `median grade 10.0 vs band
8–12`, so anything parsing that string needs updating.

  Band edges are unchanged. The pooled grade distribution shifts by 0.05 grades across the corpus, so
  no profile needed retuning, and all seven profiles keep their existing bands.

  See `eval/LIB_RPT_clear-corpus-validation_2026-08-29.md`.

## 0.4.4

## 0.4.3

## 0.4.2

## 0.4.1

### Patch Changes

- 8296001: Describe `thresholdDefault` as the floor it is, and say why the loop converged

  Measured, never asserted before: **no single dimension can fail a threshold on any
  profile.** Zero the heaviest-weighted dimension on an otherwise perfect document
  and the composite still lands at 76.9–81.8, above every threshold (68–75). A
  threshold is only failed when several dimensions fail together.

  The fixtures agree. `passive-heavy.md`, built to demonstrate one flaw, scores 95
  on `plain` and 98 on `api-docs`; its `active-voice` sits at 38 but weight 0.08
  caps the damage at 4.9 points. Five of nine fixtures clear `plain`'s 70. The only
  fixture that fails exactly one profile is `choppy-simplistic.md` on `chat`, whose
  grade-band weight of 0.24 is the anti-gaming counterweight — profile tuning is
  what makes a threshold bite, not the number.

  No threshold changed. Three descriptions did:

  - The MCP `check_convergence` tool said "Target score; reaching it yields
    'converged'". It now says floor, and that reaching it means "not catastrophic"
    rather than "done".
  - `prosemeter profiles` said "suggested threshold"; it now says "floor".
  - `packages/core/src/profiles.ts` carries the measurement and a warning not to
    calibrate against `fixtures/`, which are handcrafted to isolate single
    dimensions and so are useless as a calibration set.

  The CLI also now says _why_ it converged when the floor is what stopped it:

      Convergence: converged   (history: 90)  — 90 ≥ floor 70; pass --threshold to change

  `checkConvergence` treats clearing the threshold as a stop regardless of
  trajectory, and the CLI supplies the profile's floor when the caller passes none,
  so a first pass on a competent draft converges immediately. Printing the verdict
  alone made that look like a bug rather than a floor being cleared. Behaviour is
  unchanged; only the explanation is new.

  Full measurement in docs/LIB_ANLY_threshold-semantics_2026-08-07.md.

## 0.4.0

### Minor Changes

- e630112: Make the root export browser-safe; move baseline persistence to `prosemeter/baseline`

  `loadBaseline`, `saveBaseline`, and `DEFAULT_BASELINE_PATH` are no longer exported
  from the package root. They live at a new `prosemeter/baseline` subpath:

  ```ts
  import { loadBaseline, saveBaseline } from "prosemeter/baseline"
  ```

  **Why.** The root export re-exported them as values, which put `./baseline` —
  and with it `node:fs` and `node:path` — into the entry's module graph. The bundler
  emitted `score` and `loadBaseline` into the same chunk, so `import { score } from
"prosemeter"` pulled a Node built-in into any browser bundle. `score` is now
  reachable without it: three modules, zero `node:` specifiers.

  `BaselineFile` is still exported as a type from the root, which emits no runtime
  code. The CLI is unaffected — it always imported from the relative path.

  All six library packages also declare `"sideEffects": false`, so bundlers can
  tree-shake unused dimensions.

## 0.3.2

## 0.3.1

## 0.3.0

### Minor Changes

- fdaf4cb: Rename four dimensions so every dimension is virtue-named, and fix the hedging false-positive rate.

  **Breaking: four dimension IDs renamed.** Every dimension scores 0–100 with 100 as best, but four
  were named after the defect they detect, so `passive-voice: 100` read as "lots of passive voice"
  when it means the opposite. A reader misread `sentence-complexity: 85` as "this text is complex".
  That matters most for the agent-facing JSON, which is read fresh each session with no memory of a
  correction.

  | before                | after                 |
  | --------------------- | --------------------- |
  | `sentence-complexity` | `sentence-simplicity` |
  | `passive-voice`       | `active-voice`        |
  | `hedging`             | `directness`          |
  | `redundancy`          | `concision`           |

  Rule names are a separate namespace and are unchanged — `retext-passive`, `retext-intensify`,
  `retext-repeated-words`, and `retext-redundant-acronyms` all keep their names, because rules _are_
  defect detectors. Band-shaped dimensions (`grade-band`, `section-length`, and the rest) are
  unchanged too; `grade-band` is bidirectional, so a virtue name would misdescribe it.

  **Migration.** Update `weights` and `dimensionOptions` keys in any `prosemeter.config.json`, and
  any code reading `ScoreResult.dimensions[].id` or `Finding.dimension`. Config validation now
  rejects the old names with the replacement in the message rather than silently ignoring them:

  ```
  Validation failed: weights.hedging was renamed to "directness" in 0.3.0
  ```

  Saved baselines from 0.2.x still load, but `compareBaseline` matches dimensions by id, so
  per-dimension deltas for the four renamed dimensions will read as removed-and-added until you
  re-baseline.

  **Fix: `directness` no longer flags ordinary grammar.** `retext-intensify` matches on the word
  alone with no regard for syntactic role, and its `weasels` list carries grammar (`that` as a
  complementizer, `so` as a conjunction, `up`/`back` as phrasal-verb particles) plus plain verbs
  (`works`, `helps`, `supports`) that are only weasels under narrative-writing advice. The dimension
  ran backwards on the calibration fixtures as a result, scoring `chat-jargon` (35) above
  `chat-clear` (24) on 13 "hedges" in 160 words containing essentially none.

  `HEDGE_IGNORE_DEFAULT` filters those while keeping genuine hedges (`probably`, `might`, `seems`,
  `arguably`, `relatively`, `several`, and the intensifiers). The pair now separates correctly at 80
  against 41. Scores on the `directness` dimension will rise for most documents, which moves the
  composite slightly.

  **New: retext dimensions accept per-profile options.** `dimensionOptions.directness.ignore` adds
  words to the ignore list, and `useDefaultIgnore: false` drops the built-in list. Previously
  `retext-dimension.ts` built its plugin with no arguments, so no profile could configure it.

## 0.2.0

### Minor Changes

- 000a2e8: Convergence: add a `regressing` verdict and dimension-churn detection.

  `checkConvergence` now returns `regressing` for a sustained decline (≥2 significant, all-negative deltas in the window) instead of folding it into `plateaued`. The loop contract is unchanged — revise while `improving`, stop on anything else — but the stop _reason_ is now honest, so a harness can attach policy (on `regressing`, prefer reverting to the highest-scoring prior draft over continuing from the latest).

  New `checkConvergenceDetailed(history, dimensions, options)` returns `{ verdict, churning }`, where `churning` lists dimensions that oscillate or regress under a flat composite — the signature of an agent trading one dimension for another rather than converging. New `DimensionHistory` and `ConvergenceReport` types.

  The `check_convergence` MCP tool gains an optional `dimensions` parameter and now returns `{ verdict, churning, detail }` (previously `{ verdict, detail }`).

  **Behavior change — read before upgrading:** score histories that previously classified as `plateaued` for a sustained decline now classify as `regressing`. If you branch on the string `plateaued` to auto-accept or ship a draft, add a `regressing` case first — you do not want a regression to inherit accept-on-plateau behavior. TypeScript consumers with an exhaustive `switch` on `ConvergenceVerdict` will need the new case. The MCP tool's return shape changed from a bare `{ verdict, detail }` to `{ verdict, churning, detail }`; clients that read `.verdict` are unaffected.
