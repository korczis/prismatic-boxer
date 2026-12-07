# Entity pages

Everything that can have a page has one. Every row of every table the app runs on (an exercise, a
technique, a fault, a metric of the biomechanics table, a threshold constant, a plan and each of
its days, a glossary term, a grade, a rank, a joint group, a body segment, and each training in
the person's journal) is an *entity*, and one generic renderer draws a page for each of them at
`#/k/<kind>/<id>`. A kind's index is `#/k/<kind>`; the hub of every kind is `#/k`. The library
(`#/knihovna`) is the searchable shelf over the same entities, and every card on it leads to its
page.

Nothing on a page is written for that page. The rows come from the tables, the relations are
derived from the data, the numbers are the constants the analysers run with, and a row added to
any table has its page, its library card and its relations the day it lands, with no other edit
(`tests/unit/entities.test.ts` proves it by adding rows to the tables and rebuilding).

## Kinds

<!-- boxer:derived:begin kinds -->
| Kind | Czech | Source table | Pages | Relations out | Relations in | Index |
| --- | --- | --- | --- | --- | --- | --- |
| `exercise` | Cviky | [`src/vision/types.ts`](../src/vision/types.ts) | 3 | 180 | 377 | <https://korczis.github.io/prismatic-boxer/app/#/k/exercise> |
| `technique` | Techniky | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 7 | 233 | 22 | <https://korczis.github.io/prismatic-boxer/app/#/k/technique> |
| `defence` | Obrana | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 5 | 71 | 5 | <https://korczis.github.io/prismatic-boxer/app/#/k/defence> |
| `combo` | Kombinace | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 3 | 28 | 3 | <https://korczis.github.io/prismatic-boxer/app/#/k/combo> |
| `stance` | Postoje | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 2 | 24 | 2 | <https://korczis.github.io/prismatic-boxer/app/#/k/stance> |
| `fault` | Chyby | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 7 | 42 | 19 | <https://korczis.github.io/prismatic-boxer/app/#/k/fault> |
| `metric` | Veličiny | [`src/biomech/metrics.ts`](../src/biomech/metrics.ts) | 89 | 375 | 392 | <https://korczis.github.io/prismatic-boxer/app/#/k/metric> |
| `measure` | Měření | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 8 | 31 | 33 | <https://korczis.github.io/prismatic-boxer/app/#/k/measure> |
| `grade` | Známky | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 5 | 5 | 1 | <https://korczis.github.io/prismatic-boxer/app/#/k/grade> |
| `rank` | Hodnosti | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 5 | 14 | 4 | <https://korczis.github.io/prismatic-boxer/app/#/k/rank> |
| `term` | Pojmy | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 15 | 54 | 78 | <https://korczis.github.io/prismatic-boxer/app/#/k/term> |
| `plan` | Plány | [`src/workout/plans.json`](../src/workout/plans.json) | 9 | 60 | 34 | <https://korczis.github.io/prismatic-boxer/app/#/k/plan> |
| `planDay` | Dny plánů | [`src/workout/plans.json`](../src/workout/plans.json) | 34 | 132 | 34 | <https://korczis.github.io/prismatic-boxer/app/#/k/planDay> |
| `session` | Tréninky | [`src/store/journal.ts`](../src/store/journal.ts) | 0 (the journal: one per training) | 0 | 0 | <https://korczis.github.io/prismatic-boxer/app/#/k/session> |
| `joint` | Klouby | [`src/vision/framing.ts`](../src/vision/framing.ts) | 7 | 0 | 230 | <https://korczis.github.io/prismatic-boxer/app/#/k/joint> |
| `segment` | Segmenty těla | [`src/kernel/biomech.ts`](../src/kernel/biomech.ts) | 14 | 37 | 14 | <https://korczis.github.io/prismatic-boxer/app/#/k/segment> |
| `constant` | Prahy a konstanty | [`src/guides/sources.json`](../src/guides/sources.json) | 72 | 83 | 121 | <https://korczis.github.io/prismatic-boxer/app/#/k/constant> |

**285 pages** without a journal, joined by **1369 relations**, 0 of them unresolved. Every relation is walkable both ways: a page lists what it leads to and what leads to it.

```mermaid
graph LR
  combo -->|3| constant
  combo -->|3| exercise
  combo -->|3| joint
  combo -->|12| metric
  combo -->|7| technique
  constant -->|33| exercise
  constant -->|50| term
  defence -->|19| constant
  defence -->|5| exercise
  defence -->|5| fault
  defence -->|5| joint
  defence -->|37| metric
  exercise -->|3| combo
  exercise -->|16| constant
  exercise -->|5| defence
  exercise -->|7| fault
  exercise -->|11| joint
  exercise -->|129| metric
  exercise -->|2| stance
  exercise -->|7| technique
  fault -->|11| constant
  fault -->|7| exercise
  fault -->|19| joint
  fault -->|5| metric
  grade -->|5| measure
  measure -->|17| constant
  measure -->|1| fault
  measure -->|1| grade
  measure -->|12| measure
  metric -->|5| constant
  metric -->|196| exercise
  metric -->|160| joint
  metric -->|14| segment
  plan -->|26| exercise
  plan -->|34| planDay
  planDay -->|98| exercise
  planDay -->|34| plan
  rank -->|5| constant
  rank -->|5| measure
  rank -->|4| rank
  segment -->|23| joint
  segment -->|14| metric
  stance -->|4| constant
  stance -->|2| exercise
  stance -->|2| joint
  stance -->|8| metric
  stance -->|8| technique
  technique -->|23| constant
  technique -->|7| exercise
  technique -->|2| fault
  technique -->|7| joint
  technique -->|7| measure
  technique -->|187| metric
  term -->|18| constant
  term -->|4| fault
  term -->|4| measure
  term -->|28| term
```
<!-- boxer:derived:end kinds -->

## How a page is built

[`src/entities/types.ts`](../src/entities/types.ts) defines the shapes. A **kind** names its
source table, its Czech titles, an intro, how to use its pages, its method and limits, and the
common misreadings with their fixes; its `list(ctx)` turns the rows into **entities**. An entity
is data, never markup: a title, a summary, badges, a facet for the index's filter, **sections** of
**blocks** (paragraphs, lists, facts, notes, code quoted from the source), **relations**, **chart
specs**, an optional figure of the synthetic athlete, a **3D hook**, links to the app's own pages
that also show the row, a runnable demo, and search keywords. `ctx` carries the journal, so the
training kind and the relations to trainings come from the person's own records.

[`src/entities/registry.ts`](../src/entities/registry.ts) lists the kinds and builds the
**world**: every entity of every kind, and the relation graph built once. A relation is declared
on one side only; the graph indexes its backlink, so a page lists what it leads to (*Souvisí*)
and what leads to it (*Odkazují sem*). A relation whose target does not exist is collected in
`broken` and the unit suite refuses it.

[`src/ui/entity-html.ts`](../src/ui/entity-html.ts) renders a page, an index and the hub as text
(the unit suite renders every page of every kind); [`src/ui/entity.ts`](../src/ui/entity.ts)
mounts it and drives what moves. Every page has the same parts, summary first and the depth in
folds (progressive disclosure): the header with the kind, badges, the summary, the kind's intro
and the actions; the figure and the live charts; the row's own sections; *how to use the page*,
*what the elements mean*, *method and limits* and *common mistakes and fixes*; the relations and
the backlinks as cards, grouped by kind; and the previous and next row of the kind.

## Derivations

[`src/entities/derive.ts`](../src/entities/derive.ts) holds what every kind shares.

- **Exercise of a motion.** Which exercise a technique or a fault belongs to is decided by the
  real coach: the synthetic athlete performs the row's motion and `Coach` reports what it
  recognises.
- **Faults of an exercise** are read from the analyser itself (`Coach.counts(ex).faults`).
- **The metric that measures a fault** is the kernel angle whose three joints are exactly the
  joints the fault's guide names (shoulder, elbow, wrist is the elbow angle). Faults no angle
  matches say so instead of guessing.
- **Thresholds.** Constants are pieces of text that link to their page, valued from the module;
  `src/guides/sources.json` (written by `scripts/readme.mjs`) gives each its file, line and the
  comment above it, and the unit is read from the guides or from that comment.
- **Techniques and faults** relate when they share a threshold; techniques and metrics when the
  metric is computed from the joint the technique's figure follows.
- **Metrics and exercises** relate when the metric's context (standing, plank) fits the posture
  of the exercise's guide motion, which is a plank when its torso tilts past `PLANK_TILT`.
- **Trainings** relate to their exercises, faults, recognised techniques (through `termOf` on the
  journal's detail keys), their grade and the plan day their routine id names.

## Charts

Two chart kinds go through the app's one ECharts layer ([`src/ui/charts.ts`](../src/ui/charts.ts),
registry entries `entity-demo` and `entity-journal`).

- **Demo** charts stream the synthetic athlete's motion, frame by frame at the camera's rate,
  through the TypeScript twin of the biomechanics kernel
  ([`src/entities/demo.ts`](../src/entities/demo.ts)). The reader switches the metric and the
  side, pauses, and fills the screen (Escape leaves); threshold lines come from the constants of
  the faults the metric measures. The stream stops off screen, and under reduced motion it draws
  one still window that the reader can start.
- **Journal** charts read one point per training from the journal
  ([`src/entities/journal.ts`](../src/entities/journal.ts)); a bar opens that training's page. An
  empty journal says so and links to the demo.

## State in the address

A page keeps its unfolded sections (`open`), the figure's moment (`t`), the chart's metric (`m`)
and side (`side`), and what fills the screen (`max=figure|chart-<n>`) in the address; an index
keeps its search (`q`) and filter (`f`). A link reopens the page exactly as it was.

## 3D hook

Pages with a figure render it inside `[data-skeleton-slot="<kind>:<id>"]` with the motion, its
window, the hand and the joints as data attributes; pages without one carry the same slot hidden,
keyed and with their joints. The generic three.js component (`<boxer-skeleton>`, branch
`feat/biomech-3d`) mounts into these slots when it lands; until then the 2D figure of
[`src/ui/figure.ts`](../src/ui/figure.ts) fills them.

## Integration with the other pages

The entity pages wrap the app's own views rather than repeating them: an exercise links its full
guide (`#/navody?ex=`), a technique, fault, measure or term its glossary entry (`#/slovnik?term=`),
a plan its progress view (`#/plany?plan=`), a plan day the routine that starts it, and a training
its record in the history (`#/historie?session=`). A technique's guide written as structured
sections renders inside its page as further sections.

## Limits

- The demo charts show the synthetic athlete, not the person; the person's numbers are in the
  journal charts, which hold a block's summary, not its frames.
- Metrics the page measures itself (telemetry: frame times, latency) have no demo chart.
- The training pages exist only in the browser that holds the journal and are kept off the
  public library shelf.

## See also

- [Glossary](glossary.md): the terms the measure, grade, rank and term kinds are built from.
- [Biomechanics](biomechanics.md): the metric table behind the metric and segment kinds.
- [Recognition rules](recognition.md): the analysers and their thresholds.
- [Architecture](architecture.md): the modules, `src/entities/` among them.
- [Testing](testing.md): the unit and end-to-end suites that walk every kind.
