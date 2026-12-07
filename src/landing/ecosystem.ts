// The owner's projects BoxER is built on or stands beside, stated once. The landing's footer,
// the README and docs/ai.md are all drawn from this table (scripts/readme.mjs), and the unit
// suite refuses an entry whose evidence is not in this repository: a layer BoxER claims to use
// has to be visible in the tree.

/** How BoxER relates to a project. */
export type EcosystemRole = 'supervision' | 'ui' | 'hub' | 'template' | 'sibling';

export interface EcosystemEntry {
  id: string;
  name: string;
  url: string;
  role: EcosystemRole;
  /** What BoxER takes from it, for the documentation (English). */
  en: string;
  /** The same for the landing (Czech, ADR 0008). */
  cs: string;
  /** Paths in this repository that show the use. A sibling shares a stance, not code: none. */
  evidence: readonly string[];
}

/** The order of the roles in every table and in the footer. */
export const ROLE_ORDER: readonly EcosystemRole[] = [
  'supervision', 'ui', 'hub', 'template', 'sibling',
];

export const ROLE_NAME: Record<EcosystemRole, { en: string; cs: string }> = {
  supervision: { en: 'Supervision', cs: 'Dohled' },
  ui: { en: 'UI layer', cs: 'Rozhraní' },
  hub: { en: 'Hub', cs: 'Rozcestník' },
  template: { en: 'Template', cs: 'Předloha' },
  sibling: { en: 'Sibling', cs: 'Příbuzný projekt' },
};

export const ECOSYSTEM: readonly EcosystemEntry[] = [
  {
    id: 'majordomus',
    name: 'Majordomus',
    url: 'https://majordomus.dev/',
    role: 'supervision',
    en: 'Owns the .ai layer: one policy for every agent, scoped tasks, decisions, and a finish '
      + 'that needs production to serve the change',
    cs: 'Dohled nad AI vrstvou: pravidla, úkoly, rozhodnutí; hotovo až v produkci',
    evidence: ['.ai/manifest.yaml', '.ai/repo/policy.yaml', 'docs/ai.md'],
  },
  {
    id: 'flowbite-pro',
    name: 'Flowbite Pro',
    url: 'https://flowbite.com/pro/',
    role: 'ui',
    en: 'Every view of the app and the landing, on the owner\'s licence, held by the Flowbite '
      + 'gate',
    cs: 'Každá obrazovka aplikace i úvodní stránka',
    evidence: ['scripts/gates/flowbite.mjs', '.ai/repo/skills/fleet-flowbite-pro/SKILL.md'],
  },
  {
    id: 'hub',
    name: 'korczis.github.io',
    url: 'https://korczis.github.io/',
    role: 'hub',
    en: 'The owner\'s hub: BoxER among the live projects, and the home of the interlinking, '
      + 'NDA and deployed-is-current rules this repository adopted',
    cs: 'Rozcestník autora se všemi živými projekty',
    evidence: [
      '.ai/repo/rules/project/everything-interlinked.v1.md',
      '.ai/repo/rules/project/nda-never-named.v1.md',
      '.ai/repo/rules/project/production-verified.v1.md',
    ],
  },
  {
    id: 'sonic-playground',
    name: 'Sonic Playground',
    url: 'https://github.com/korczis/sonic-playground',
    role: 'template',
    en: 'The new-code coverage gate: every changed line must run under a test, the UI in a real '
      + 'browser',
    cs: 'Předloha brány, která odmítne neotestovaný řádek',
    evidence: ['scripts/coverage.mjs', '.ai/repo/rules/project/new-code-tested.v1.md'],
  },
  {
    id: 'oscilla',
    name: 'Oscilla',
    url: 'https://korczis.github.io/oscilla/',
    role: 'sibling',
    en: 'A zero-install acoustic laboratory in the browser: the same no-server, measured, '
      + 'honest stance',
    cs: 'Akustická laboratoř v prohlížeči, bez instalace',
    evidence: [],
  },
  {
    id: 'algoglyph',
    name: 'Algoglyph',
    url: 'https://korczis.github.io/algoglyph/',
    role: 'sibling',
    en: 'Algorithms and physics as seeded, interactive p5.js glyphs, on the same p5 layer '
      + 'that draws BoxER\'s athlete',
    cs: 'Algoritmy a fyzika jako interaktivní p5.js glyfy',
    evidence: [],
  },
];

/** The entries in role order, then as listed. */
export function byRole(entries: readonly EcosystemEntry[] = ECOSYSTEM): EcosystemEntry[] {
  return [...entries].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}
