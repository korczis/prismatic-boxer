# Evidence for BoxER's measurements

Every biomechanical number BoxER shows is held to an error budget taken from the literature, and
this folder holds that literature and the simulations behind it.

- [The literature dossier](forensic-biomechanics.md): sampling rates, filtering and
  differentiation, the accuracy of markerless and monocular pose estimation, punch biomechanics,
  forensic standards (Daubert, ISO/IEC 17025, GUM, ENFSI, SWGDE, the FSR gait code) translated
  into requirements, camera requirements, validation methodology, and the error budget per
  quantity that [`content/budgets/`](../../content/budgets/) takes its values from.
- [`content/sources.json`](../../content/sources.json): every source the dossier cites, each with
  its kind, checked against Crossref, Europe PMC, the publisher or the official document.
- [`scripts/evidence/`](../../scripts/evidence/): the two seeded simulations the dossier marks
  `[I-sim]`, with their committed output;
  [`tests/unit/evidence.test.ts`](../../tests/unit/evidence.test.ts) reruns them and checks each
  number the dossier quotes.

How the budgets are applied, measured and shown: [recognition.md, method and
evidence](../recognition.md#metodika-a-důkazy-method-and-evidence).
