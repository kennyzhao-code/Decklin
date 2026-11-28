import { templateGenerator } from "./template-generator";
import type { DeckGenerator, PitchBrief } from "./types";

export * from "./types";
export * from "./read-files";
export { buildTemplateDeck, metricsAssets, storeBrief } from "./template-generator";

/**
 * Registered deck generators. To add the LLM later:
 * 1. Add an API route (e.g. src/app/api/generate-deck/route.ts) that takes
 *    `serializeBriefForModel(brief)`, calls the model, and returns slide JSON.
 * 2. Add an `llmGenerator` here whose `generate` POSTs to that route and maps the
 *    reply onto PitchSlide[] (validate it; fall back to `templateGenerator` on error).
 * 3. Set DEFAULT_GENERATOR_ID to "llm". The UI already awaits `generate`, shows a
 *    loading state, honors `signal` for cancel, and lists `warnings`.
 */
export const DECK_GENERATORS: Record<string, DeckGenerator> = {
  [templateGenerator.id]: templateGenerator,
};

export const DEFAULT_GENERATOR_ID = templateGenerator.id;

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
