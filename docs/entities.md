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
| `exercise` | Cviky | [`src/vision/types.ts`](../src/vision/types.ts) | 7 | 413 | 837 | <https://korczis.github.io/prismatic-boxer/app/#/k/exercise> |
| `technique` | Techniky | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 21 | 620 | 82 | <https://korczis.github.io/prismatic-boxer/app/#/k/technique> |
| `defence` | Obrana | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 5 | 71 | 15 | <https://korczis.github.io/prismatic-boxer/app/#/k/defence> |
| `combo` | Kombinace | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 7 | 96 | 13 | <https://korczis.github.io/prismatic-boxer/app/#/k/combo> |
| `stance` | Postoje | [`src/analysis/techniques.ts`](../src/analysis/techniques.ts) | 2 | 32 | 4 | <https://korczis.github.io/prismatic-boxer/app/#/k/stance> |
| `fault` | Chyby | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 16 | 95 | 37 | <https://korczis.github.io/prismatic-boxer/app/#/k/fault> |
| `metric` | Veličiny | [`src/biomech/metrics.ts`](../src/biomech/metrics.ts) | 89 | 643 | 865 | <https://korczis.github.io/prismatic-boxer/app/#/k/metric> |
| `measure` | Měření | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 9 | 35 | 35 | <https://korczis.github.io/prismatic-boxer/app/#/k/measure> |
| `grade` | Známky | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 5 | 5 | 1 | <https://korczis.github.io/prismatic-boxer/app/#/k/grade> |
| `rank` | Hodnosti | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 5 | 14 | 4 | <https://korczis.github.io/prismatic-boxer/app/#/k/rank> |
| `term` | Pojmy | [`src/analysis/glossary.ts`](../src/analysis/glossary.ts) | 21 | 93 | 107 | <https://korczis.github.io/prismatic-boxer/app/#/k/term> |
| `plan` | Plány | [`src/workout/plans.json`](../src/workout/plans.json) | 13 | 93 | 50 | <https://korczis.github.io/prismatic-boxer/app/#/k/plan> |
| `planDay` | Dny plánů | [`src/workout/plans.json`](../src/workout/plans.json) | 50 | 208 | 50 | <https://korczis.github.io/prismatic-boxer/app/#/k/planDay> |
| `session` | Tréninky | [`src/store/journal.ts`](../src/store/journal.ts) | 0 (the journal: one per training) | 0 | 0 | <https://korczis.github.io/prismatic-boxer/app/#/k/session> |
| `joint` | Klouby | [`src/vision/framing.ts`](../src/vision/framing.ts) | 7 | 0 | 289 | <https://korczis.github.io/prismatic-boxer/app/#/k/joint> |
| `segment` | Segmenty těla | [`src/kernel/biomech.ts`](../src/kernel/biomech.ts) | 14 | 37 | 14 | <https://korczis.github.io/prismatic-boxer/app/#/k/segment> |
| `constant` | Prahy a konstanty | [`src/guides/sources.json`](../src/guides/sources.json) | 159 | 210 | 289 | <https://korczis.github.io/prismatic-boxer/app/#/k/constant> |
| `budget` | Rozpočty chyby | [`content/budgets`](../content/budgets) | 11 | 38 | 11 | <https://korczis.github.io/prismatic-boxer/app/#/k/budget> |

**441 pages** without a journal, joined by **2215 links** (distinct pairs of pages). The tables declare them in 2703 relations, 0 unresolved: some links are declared from both ends. Every link is walkable both ways and is one card on either page. **147 pages** draw a live chart of the synthetic athlete, 137 a chart of the journal; the rest have nothing that moves to draw.

```mermaid
graph LR
  budget -->|23| exercise
  budget -->|4| metric
  budget -->|11| term
  combo -->|11| constant
  combo -->|7| exercise
  combo -->|7| joint
  combo -->|52| metric
  combo -->|19| technique
  constant -->|4| combo
  constant -->|10| defence
  constant -->|118| exercise
  constant -->|24| technique
  constant -->|54| term
  defence -->|19| constant
  defence -->|5| exercise
  defence -->|5| fault
  defence -->|5| joint
  defence -->|37| metric
  exercise -->|7| combo
  exercise -->|46| constant
  exercise -->|5| defence
  exercise -->|16| fault
  exercise -->|29| joint
  exercise -->|287| metric
  exercise -->|2| stance
  exercise -->|21| technique
  fault -->|27| constant
  fault -->|16| exercise
  fault -->|42| joint
  fault -->|10| metric
  grade -->|5| measure
  measure -->|19| constant
  measure -->|3| fault
  measure -->|1| grade
  measure -->|12| measure
  metric -->|25| constant
  metric -->|444| exercise
  metric -->|160| joint
  metric -->|14| segment
  plan -->|43| exercise
  plan -->|50| planDay
  planDay -->|158| exercise
  planDay -->|50| plan
  rank -->|5| constant
  rank -->|5| measure
  rank -->|4| rank
  segment -->|23| joint
  segment -->|14| metric
  stance -->|4| constant
  stance -->|2| exercise
  stance -->|2| joint
  stance -->|8| metric
  stance -->|16| technique
  technique -->|2| combo
  technique -->|106| constant
  technique -->|21| exercise
  technique -->|4| fault
  technique -->|21| joint
  technique -->|9| measure
  technique -->|453| metric
  technique -->|2| stance
  technique -->|2| technique
  term -->|11| budget
  term -->|27| constant
  term -->|9| fault
  term -->|4| measure
  term -->|42| term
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
**world**: every entity of every kind, and the relation graph built once. The
graph indexes every relation from its target too, so a page lists what it leads to (*Souvisí*)
and what else leads to it (*Odkazují sem*). Where both rows declare the other (an exercise and its
faults), the link is one: one card, counted once. A relation whose target does not exist is collected in
`broken` and the unit suite refuses it.

[`src/ui/entity-html.ts`](../src/ui/entity-html.ts) renders a page, an index and the hub as text
(the unit suite renders every page of every kind); [`src/ui/entity.ts`](../src/ui/entity.ts)
mounts it and drives what moves. Every page has the same parts, summary first and the depth in
folds (progressive disclosure): the header with the kind, badges, the summary, the kind's intro
and the actions; the figure and the live charts; the row's own sections; *how to use the page*,
*what the elements mean*, *method and limits* and *common mistakes and fixes*; the relations and
the backlinks as cards, grouped by kind; and the previous and next row of the kind.

A row that a plate of the sister gallery [algoglyph](https://korczis.github.io/algoglyph/)
explains also shows that plate as a card, after its own sections
([`src/ui/plates.ts`](../src/ui/plates.ts)); the glossary entry of the row shows the same cards.
Which plate explains which row is declared once, in the `about` list of each plate in `PLATES`
([`src/landing/family.ts`](../src/landing/family.ts)); the README, `docs/glossary.md` and the
*Explained on algoglyph* section of each document a plate names are generated from it. A plate
that simulates physics a camera cannot measure (a punch's impact, the kinetic chain) carries a
*model* badge.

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
  comment above it and its unit: the one its line ends with (`// ms`), else the one the comment
  names. A shared comment that names two units, or a number without one, stops the generator. A
  constant's Czech summary says its value and what it decides, from its knob in the analyser
  laboratory and the faults, techniques and terms that use it; the comment stays quoted as code.
- **Techniques and faults** relate when they share a threshold; techniques and metrics when the
  metric is computed from the joint the technique's figure follows (the ankle for footwork). A
  combination relates to its punches and to the footwork that closes it.
- **A threshold no technique names** (`FOOT_GAP`, `HIPS_TURN`) relates to the techniques read with
  the other thresholds of its file.
- **Metrics and exercises** relate when the metric's context (standing, plank) fits the posture
  of the exercise's guide motion, which is a plank when its torso tilts past `PLANK_TILT`, or when
  it reads the joint one of the exercise's faults is measured at (the knee of a squat).
- **Trainings** relate to their exercises, faults, recognised techniques (by the
  journal's detail keys; a straight punch is stored without its hand, so it leads to the jab and
  the cross), their grade and the plan day their routine id names.

## Charts

Two chart kinds go through the app's one ECharts layer ([`src/ui/charts.ts`](../src/ui/charts.ts),
registry entries `entity-demo` and `entity-journal`).

- **Demo** charts stream the synthetic athlete's motion, frame by frame at the camera's rate,
  through the TypeScript twin of the biomechanics kernel
  ([`src/entities/demo.ts`](../src/entities/demo.ts)). The reader switches the metric and the
  side, pauses, and fills the screen (Escape leaves); none of it restarts the stream or moves the
  focus. Dashed lines are the thresholds the page is about, or those of the faults of the exercise
  being played. A metric is drawn on a motion that moves it
  ([`src/entities/live.ts`](../src/entities/live.ts)); where none does (a mass, a tracking gap),
  there is no chart and the page says why. The stream stops off screen, and under reduced motion it draws
  one still window that the reader can start.
- **Journal** charts read one point per training from the journal
  ([`src/entities/journal.ts`](../src/entities/journal.ts)); a bar opens that training's page.
  Trainings of the demo athlete are not the person's and are never counted, as for the rank. An
  empty journal says so.

## State in the address

A page keeps its unfolded sections (`open`), the figure's moment (`t`), the chart's metric (`m`)
and side (`side`), and what fills the screen (`max=figure|chart-<n>`) in the address; an index
keeps its search (`q`) and filter (`f`). A link reopens the page exactly as it was.

## 3D hook

Pages with a figure render it inside `[data-skeleton-slot="<kind>:<id>"]` with the motion, its
window, the hand and the joints as data attributes; pages without one carry the same slot hidden,
keyed and with their joints. The 2D figure of [`src/ui/figure.ts`](../src/ui/figure.ts) fills
them. A hook that names a `technique` adds a card with the [3D skeleton](embedding.md) doing it
([`src/viz3d/panel.ts`](../src/viz3d/panel.ts)), loaded when the card comes near the screen.

## Integration with the other pages

The entity pages hold no text of their own for what another view already tells: an exercise and a
fault render the rows of the guide catalogue ([`src/guides/catalogue.ts`](../src/guides/catalogue.ts)),
the same the guides page renders, so there is one copy of it. Each page links the app's own view
too: an exercise its full guide (`#/navody?ex=`) and its analyser laboratory (`#/analyzator?ex=`),
a technique its guide step by step (`#/navody?t=`), a technique, fault, measure or term its
glossary entry (`#/slovnik?term=`), a plan its progress view (`#/plany?plan=`), a plan day the
routine that starts it, and a training its record in the history (`#/historie?session=`).

## Limits

- The demo charts show the synthetic athlete, not the person; the person's numbers are in the
  journal charts, which hold a block's summary, not its frames.
- Metrics the page measures itself (telemetry: frame times, latency) have no demo chart, and
  neither has a metric the synthetic athlete never moves.
- A fault the synthetic athlete does not play shows the correct form, and its caption says so.
- The training pages exist only in the browser that holds the journal and are kept off the
  public library shelf.

## See also

- [Glossary](glossary.md): the terms the measure, grade, rank and term kinds are built from.
- [Biomechanics](biomechanics.md): the metric table behind the metric and segment kinds.
- [Recognition rules](recognition.md): the analysers and their thresholds.
- [Architecture](architecture.md): the modules, `src/entities/` among them.
- [Testing](testing.md): the unit and end-to-end suites that walk every kind.
