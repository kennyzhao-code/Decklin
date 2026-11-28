import { llmGenerator } from "./llm-generator";
import { templateGenerator } from "./template-generator";
import type { DeckGenerator, PitchBrief } from "./types";

export * from "./types";
export * from "./read-files";
export { buildTemplateDeck, metricsAssets, storeBrief } from "./template-generator";
export { deckFromOutline } from "./llm-generator";

/**
 * Registered deck generators.
 * - llm (default): the browser POSTs the brief to /api/generate-deck, which asks Claude for a
 *   structured slide outline (TERMINALX26_API_KEY, server-side only). Falls back to the
 *   template draft if the call fails, with a warning.
 * - template: rule-based, runs in the browser, no network.
 */
export const DECK_GENERATORS: Record<string, DeckGenerator> = {
  [llmGenerator.id]: llmGenerator,
  [templateGenerator.id]: templateGenerator,
};

export const DEFAULT_GENERATOR_ID = llmGenerator.id;

export function getDeckGenerator(id: string = DEFAULT_GENERATOR_ID): DeckGenerator {
  return DECK_GENERATORS[id] ?? templateGenerator;
}

/** The brief as one plain-text document, ready to put in a model prompt. */
export function serializeBriefForModel(brief: PitchBrief): string {
  const parts: string[] = [
    `# Pitch brief`,
    `Title: ${brief.title || "(not given)"}`,
    `Occasion: ${brief.occasion || "(not given)"}`,
    `Audience: ${brief.audience || "(not given)"}`,
    `Goal: ${brief.goal || "(not given)"}`,
  ];
  if (brief.durationMinutes) parts.push(`Length: ${brief.durationMinutes} minutes`);
  if (brief.notes.trim()) parts.push("", "## Notes from the presenter", brief.notes.trim());

  for (const f of brief.files) {
    parts.push("", `## File: ${f.name} (${f.role})`);
    if (f.unreadableReason) {
      parts.push(`[not readable: ${f.unreadableReason}]`);
    } else if (f.role === "metrics" && f.table) {
      parts.push([f.table.headers, ...f.table.rows].map((r) => r.join(" | ")).join("\n"));
    } else if (f.role === "media") {
      parts.push("[image]");
    } else if (f.text) {
      parts.push(f.text);
    }
  }
  return parts.join("\n");
}
