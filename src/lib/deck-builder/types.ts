import type { PitchDeck } from "@/lib/pitch-data";

/**
 * What a source file is for when building a deck.
 * - metrics: tabular numbers (CSV/TSV). Become spreadsheet assets + stat callouts.
 * - context: writing about the pitch (Markdown, text, JSON, PDF). Becomes slide content.
 * - media:   images. Become image slides.
 */
export type SourceFileRole = "metrics" | "context" | "media";

export interface SourceTable {
  headers: string[];
  rows: string[][];
}

/** A file the user dropped in, read into a form generators can use. */
export interface SourceFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  role: SourceFileRole;
  /** Plain text for text-like files (md, txt, csv, json). Capped at MAX_SOURCE_TEXT_CHARS. */
  text?: string;
  /** True when `text` was cut to fit the cap. */
  truncated?: boolean;
  /** Parsed rows for metrics files. */
  table?: SourceTable;
  /** Blob URL for media. Only valid in this browser tab; not persisted. */
  objectUrl?: string;
  /** Why the file could not be read as text (e.g. PDF before extraction exists). */
  unreadableReason?: string;
}

/** Everything the user tells us about the pitch. This is the input to every generator. */
export interface PitchBrief {
  title: string;
  occasion: string;
  audience: string;
  goal: string;
  durationMinutes?: number;
  notes: string;
  files: SourceFile[];
}

/** The brief as saved on a deck, so a later (LLM) pass can regenerate or refine it. */
export interface StoredBrief extends Omit<PitchBrief, "files"> {
  files: Omit<SourceFile, "objectUrl">[];
  generatedBy: string;
  generatedAt: string;
}

export interface DeckGenerationResult {
  deck: PitchDeck;
  /** Things the user should know, e.g. a file that was skipped. */
  warnings: string[];
}

/**
 * A strategy that turns a brief into a deck.
 * Today: `template` (rule-based, runs in the browser).
 * Later: an LLM generator that sends `serializeBriefForModel(brief)` to an API route.
 */
export interface DeckGenerator {
  id: string;
  label: string;
  description: string;
  generate: (
    brief: PitchBrief,
    options?: { signal?: AbortSignal }
  ) => Promise<DeckGenerationResult>;
}
