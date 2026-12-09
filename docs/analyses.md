# Analyses

The analyses page turns the journal on this device into analysis you drive: trends per
exercise, the punch mix, technique grades, form faults, weekly load against the goal, personal
bests with the latest progression, biomechanics over trainings, and insights inferred from them.

It lives at `app/#/analyza` ([`src/ui/analyses.ts`](../src/ui/analyses.ts)). Nothing leaves the
browser; every number is computed from the records [`Journal`](../src/store/journal.ts) keeps.

## Who it is for and how to use it

For anyone with a few trainings in the journal, and for a first visit without one (the demo).

1. Pick an exercise and a date range in the filters. A typed date applies when the field is
   left or Enter is pressed, never mid-typing. The address keeps the whole state (`ex`, `from`,
   `to`, `metric`, `bio`, `drill`, `demo`), so a configured view is a link; a drill the address
   cannot mean (a week that is not a Monday, a grade outside 1-5) is dropped.
2. Choose the journal measure of the trend chart and the biomechanics metric of its chart.
3. Tap anywhere in a chart, a personal best, a table row, the trainings tile, the goal tile or
   the goal insight: the card of the trainings behind that number opens
   (`drill=<kind>:<key>`), focus moves to its heading, and each training opens in the history.
   The other cards lead elsewhere: the training-days tile opens the history, the work tile sets
   the trend's measure to work, a trend insight sets the exercise and measure of the trend
   chart, and the fault insight opens the guide with the fix. The weekly load and the goal
   count every training of the range, whichever exercise is filtered, and the week still under
   way is never counted as missed.
4. Maximise a chart to the viewport with its corner button; Escape restores it and returns
   focus. Under every chart are an accessible data table and an explanation of what it shows,
   how it is measured, its units, its limits and what to do next.

## Derived, never hand-typed

The aggregations are pure functions in [`src/store/analyses.ts`](../src/store/analyses.ts),
unit-tested on fixed journals in [`tests/unit/analyses.test.ts`](../tests/unit/analyses.test.ts):

- Exercises come from `EXERCISES` (`src/vision/types.ts`): a new exercise gets its rows, trend
  series, bests and filter option with no edit to the page, and a unit test proves it.
- The journal measures (volume, sets, work and hold time, tempo, technique score, rest) are one
  table, `ANALYSIS_METRICS`; the filter, the trend, the bests and the insights read it.
- Punches come from `PUNCH_KINDS`, grades and their thresholds from `GRADES`, faults from the
  glossary's `FAULTS` (unknown fault keys still count), fixes from `FAULT_GUIDES`.
- Biomechanics come from the metric table of ADR 0009 ([`src/biomech/metrics.ts`](../src/biomech/metrics.ts)):
  a block may carry `biomech`, a summary by metric id, and `isSummary` decides which rows of the
  table are session summaries (punch, rep and energy metrics with a unit, not a live stream).
  The chart lists only the metrics the selected records hold.
- Insights are computed: a least-squares slope per exercise of volume and score, read once an
  exercise has `TREND_MIN_POINTS` trainings, a plateau below `FLAT_PER_WEEK` relative change a
  week; the most frequent fault with its fix; the weekly goal's met weeks and current streak.

## Live

The charts are ECharts through the one layer ([`src/ui/charts.ts`](../src/ui/charts.ts), whose
`REGISTRY` declares the six analyses charts with their drill targets and URL parameters). A
training saved in another tab updates the page at once (the `storage` event), and the demo
journal streams in training by training (off under reduced motion).

## The demo

[`src/store/demo.ts`](../src/store/demo.ts) builds weeks of trainings of the synthetic athlete:
for every exercise, the coach and the TypeScript biomechanics kernel watch the exercise's guide
motion and the motion of each of its faults, and a seeded generator scales those runs from
training to training. The same day and seed always give the same journal. It is labelled demo,
shown with a banner, and written to the journal only when the person chooses **Uložit ukázku do deníku**.

Those runs take seconds of CPU, so the page does not make them on its main thread
([issue #117](https://github.com/korczis/prismatic-boxer/issues/117)).
[`src/store/demo-client.ts`](../src/store/demo-client.ts) waits for the kernel's first answer,
then splits the exercises between up to four module workers
([`src/store/demo.worker.ts`](../src/store/demo.worker.ts),
[`src/store/demo-worker.ts`](../src/store/demo-worker.ts)), one per core past the page's own. Each
gets the page's compiled kernel by `postMessage` (or the page's reason it has none), so it counts
exactly what the page would; the page shows a status card meanwhile and builds the journal from
the same templates with `demoJournal(today, seed, templates)`. The templates are kept for the
page's later visits, and a worker that fails leaves its part to the page. The unit tests prove the
journal is the one `demoJournal` builds on the page; the end-to-end test proves the page starts
the workers.

## Hook for the 3D skeleton

A session drill carries a hidden slot, `[data-slot="skeleton-replay"]`, with `data-session` and
`data-programme`: the training as the synthetic athlete's programme (`replayOf`, one segment per
block, the motion of its most frequent fault or else the guide motion). The generic three.js
skeleton component fills that slot once it lands; the journal keeps no poses, so a replay is an
illustration of what was recorded, never the person's own movement.

## Limits

- Push-ups are counted, not timed: their work time and tempo are missing by design.
- Punches, grades and faults exist only for trainings the camera (or the demo) watched.
- Biomechanics of the person's own trainings appear once the training view saves the kernel's
  summary into the block; until then only the demo journal carries them.
- Every rate and estimate inherits the limits of the recognition: see the glossary in the app
  and [biomechanics](biomechanics.md).

## See also

- [Routine and journal](routine.md): what a record holds and how it is validated.
- [Biomechanics](biomechanics.md): the metric table the biomechanics chart reads.
- [Recognition](recognition.md): how punches, faults and grades are recognised.
- [Testing](testing.md): the unit and end-to-end suites and the coverage gate.
