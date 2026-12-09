# The bilingual web, 2026-12-08: the owner's order and four answers

The tracked record of the owner's order that made the served web bilingual, and of the four
questions asked about it, with the questions and the answers verbatim (Czech, as asked and
answered). [ADR 0014](../../adrs/0014-the-served-web-speaks-czech-and-english-with-a-switcher-and-.md)
is the decision built on it; rule `project.bilingual-web` and milestone M012 carry it out.

- **Session:** `5304097b-312d-46e4-985f-14af3aac0b1b` (Claude Code, the session orchestrating
  peer p2 of this repository's board).
- **When:** 2026-12-08, about 12:56 CET (Europe/Prague), 11:56 UTC.
- **How:** AskUserQuestion, after a three-analyst quorum review of every requirement of the
  session. The same session dispatched the foundation (branch `feat/i18n-foundation`).

## The order

> "cely web od ted navzdy ( .ai / majordomus ) musi byt dvoujazycne ( cz + eng ) + prepinac +
> automaticka detekce jazyka"

In English: the whole web, from now on and for ever (through `.ai` and Majordomus), must be
bilingual (Czech and English), with a switcher and automatic language detection.

## The questions and the answers

1. **Question:** "Dvojjazyčný web (cs + en): jaký jazyk dostane návštěvník, jehož prohlížeč není
   česky ani slovensky? Čeština a slovenština dostanou vždy češtinu, přepínač bude všude a volba
   se zapamatuje."

   **Answer:** "Angličtina (Recommended)"

   A visitor whose browser is neither Czech nor Slovak gets English; Czech and Slovak get Czech.

2. **Question:** "„Celý web od teď navždy (.ai / majordomus) dvojjazyčně“: na co se pravidlo
   vztahuje?"

   **Answer:** "BoxER teď, fleet potom (Recommended)"

   The option's text: the rule and CI gate in BoxER now; once proven here, proposed for the
   Majordomus fleet pack for algoglyph and the other sites.

3. **Question:** "Mají být dvojjazyčné i README, docs a záznamy v .ai, nebo jen web (landing,
   aplikace, /projekt, embed, náhledy)?"

   **Answer:** "Jen web, docs anglicky (Recommended)"

   The option's text: the served web cs + en; README, docs and `.ai` stay English under the
   owner's global "English everywhere" rule for documentation.

4. **Question:** "Růžová verze pro maminky po porodu (kalanetika, jóga, pilates): myslíš ji
   vážně?"

   **Answer:** "Ano, pokračuj (Recommended)"

   The option's text: phase 1 as dispatched (a pink theme, a "Po porodu" programme, a safety
   confirmation that a doctor or physiotherapist allowed it, no medical claims); phase 2 new
   exercises in Rhai. That programme is its own work (branch `feat/postpartum`); it is recorded
   here because it was asked in the same round, and its words follow this rule like every other.

## What follows from the answers

- Detection: the URL's prefix, then the stored choice, then the browser's languages (answer 1).
- Scope: BoxER's served web now: the landing, the app, `/projekt/`, `/embed/` and the social
  previews (answers 2 and 3); the fleet proposal waits until the gate has held here.
- Documentation stays English (answer 3): this record, the ADR, the rule and the docs are English.
