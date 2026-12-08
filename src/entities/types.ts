import type { Motion } from '../demo/synth';
import type { Session } from '../store/types';
import type { FigureSpec } from '../ui/figure';

/**
 * The entity framework's shapes. A kind is a table of the app (EXERCISES, TECHNIQUES, the
 * faults, the metric table, the plans, the journal ...); an entity is one row of it, described
 * as data: sections of blocks, relations to other rows, charts, a figure, a 3D hook. One
 * renderer (src/ui/entity.ts) draws every entity of every kind, so nothing here is markup.
 */

/** What a kind's rows may read besides the static tables: the person's own journal. */
export interface Context {
  sessions: readonly Session[];
}

/** A row of a kind, by kind id and row id. */
export interface Ref {
  kind: string;
  id: string;
}

/** A relation from one entity to another, with how they relate, in Czech ("hlídá", "měří"). */
export interface Rel extends Ref {
  via: string;
}

/** A piece of text that quotes the code: plain text, a constant (with its value) or a row. */
export type Piece = string
  /** A constant: its value inside a sentence, or `label` ("NAME = value") in a list. */
  | { constant: string; value: string; label?: string }
  | { ref: Ref; text: string };

/** One block of a section. Data only: the renderer decides the markup. */
export type Block =
  | { t: 'p'; parts: Piece[] }
  | { t: 'list'; items: Piece[][]; ordered?: boolean }
  | { t: 'facts'; rows: Array<[string, Piece[]]> }
  | { t: 'note'; parts: Piece[]; tone: 'warn' | 'info' }
  /** Text quoted from the code in English (a formula, a doc comment), marked as such. */
  | { t: 'code'; text: string }
  | { t: 'links'; links: Link[] };

export interface Link {
  label: string;
  href: string;
  /** Leaves the app (GitHub, a document); opens in a new tab. */
  external?: boolean;
}

/** A titled part of a page; the first open, the rest folded (progressive disclosure). */
export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

/** A threshold line drawn across a chart, from an exported constant. */
export interface Line {
  name: string;
  value: number;
}

/**
 * A live chart. `demo`: the synthetic athlete's `motion` streamed through the TypeScript twin of
 * the biomechanics kernel, one of `metrics` at a time, with threshold lines. `journal`: points
 * read from the person's journal, one per training.
 */
export type ChartSpec =
  | {
    type: 'demo';
    title: string;
    motion: Motion;
    /** Metric ids of src/biomech/metrics.ts the reader can switch between. */
    metrics: string[];
    /** Threshold lines per metric id. */
    lines: Record<string, Line[]>;
    /** The analyser sees shadowboxing in this motion: the punch metrics may speak. */
    boxing: boolean;
    /** The side a sided metric opens on (0 left, 1 right): the hand that works. */
    side: number;
  }
  | {
    type: 'journal';
    title: string;
    /** What a point counts, in Czech, for the axis and the tooltip. */
    unit: string;
    points(sessions: readonly Session[]): JournalPoint[];
    /** What the journal does not tell apart here, when it does not. */
    note?: string;
    /** The bars are the blocks of one training, not trainings. */
    blocks?: boolean;
  };

export interface JournalPoint {
  /** The x axis: a training's day, or a block's exercise within one training. */
  label: string;
  value: number;
  /** The training a click opens; none for a block of the training already open. */
  session?: string;
}

/** What the three.js component (<boxer-skeleton>) can show of a row. */
export interface Hook3d {
  key: string;
  /** A row of TECHNIQUES: its page shows the skeleton doing it (src/viz3d/panel.ts). */
  technique?: string;
  motion?: Motion;
  /** Landmark indices the view should highlight. */
  joints?: readonly number[];
}

export interface Entity extends Ref {
  title: string;
  /** The English term, when the row has one. */
  en?: string;
  /** One or two sentences, Czech. */
  summary: string;
  /** Short labels above the title (reliability, estimate, level). */
  badges: Array<{ text: string; tone: 'gray' | 'yellow' | 'lime' }>;
  /** The index's filter: which group of its kind the row belongs to. */
  facet: string;
  sections: Section[];
  rels: Rel[];
  charts: ChartSpec[];
  figure?: FigureSpec;
  /** What the figure shows when it is not the row itself (a fault no motion plays). */
  figureNote?: string;
  hook?: Hook3d;
  /** An image of the row (path under the site's base). */
  image?: string;
  /** The app's own pages that also show this row (guide, glossary, plan, history), and a demo. */
  pages: Link[];
  demo?: Link;
  /** Words the search matches besides the title and the summary. */
  keywords: string[];
}

/** A part a page may have; a how-to step that needs one is shown only where it is. */
export type Part = 'demo' | 'journal' | 'figure' | 'run';
export type Step = string | { needs: Part; text: string };

/** A kind: one table, its Czech names, and how its rows become entities. */
export interface Kind {
  id: string;
  /** Plural, for the index ("Chyby"), and singular, for a badge ("Chyba"). */
  title: string;
  one: string;
  /** The file that holds the table. */
  source: string;
  /** What these pages are and who they are for. */
  intro: string;
  /** How to use a page of this kind, step by step. */
  howTo: Step[];
  /** How the rows are derived and where that stops being true. */
  method: string;
  /** Misreadings of a page of this kind, each with its fix. */
  mistakes: Array<[string, string]>;
  /** Rows that exist only in this browser (the journal): not on the public library shelf. */
  personal?: boolean;
  list(ctx: Context): Entity[];
}
