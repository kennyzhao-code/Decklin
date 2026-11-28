import type { PitchDeck, PitchSlide } from "@/lib/pitch-data";
import type { DeckOutline } from "./llm-schema";
import { buildTemplateDeck, metricsAssets, storeBrief } from "./template-generator";
import type { DeckGenerationResult, DeckGenerator, PitchBrief } from "./types";

const MAX_SLIDES = 20;
const clip = (s: string, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/** Turn Claude's outline into a PitchDeck, re-checking every limit in code. */
export function deckFromOutline(outline: DeckOutline, brief: PitchBrief): DeckGenerationResult {
  const deckId = `deck-${Date.now().toString(36)}`;
  const warnings: string[] = [];

  const metricsFiles = brief.files.filter((f) => f.role === "metrics" && f.table && f.table.rows.length > 0);
  const assets = metricsAssets(metricsFiles, deckId);
  const assetByFile = new Map(metricsFiles.map((f, i) => [f.name, assets[i]]));

  for (const f of brief.files) {
    if (f.unreadableReason) warnings.push(`${f.name}: ${f.unreadableReason}`);
  }

  let drafts = outline.slides;
  if (drafts.length > MAX_SLIDES) {
    warnings.push(`The draft had ${drafts.length} slides; only the first ${MAX_SLIDES} were kept.`);
    drafts = drafts.slice(0, MAX_SLIDES);
  }

  const slides: Omit<PitchSlide, "id" | "index" | "code">[] = drafts.map((s) => {
    const asset = s.metricsFile ? assetByFile.get(s.metricsFile) : undefined;
    return {
      section: clip(s.section.toUpperCase(), 32) || "SLIDE",
      title: clip(s.title, 120) || "Untitled slide",
      subtitle: clip(s.subtitle, 220),
      bullets: s.bullets.map((b) => clip(b, 140)).filter(Boolean).slice(0, 5),
      stats: s.stats.slice(0, 3).map((st) => ({
        label: clip(st.label.toUpperCase(), 32),
        value: clip(st.value, 14),
        delta: st.delta.trim() ? clip(st.delta, 28) : undefined,
      })),
      speakerNotes: clip(s.speakerNotes, 800),
      topicKeywords: Array.from(new Set(s.topicKeywords.map((k) => k.toLowerCase().trim()).filter(Boolean))).slice(0, 6),
      layout: s.layout,
      linkedAssetId: asset?.id,
    };
  });

  // Make sure every metrics sheet is reachable from some slide.
  for (const asset of assets) {
    if (slides.some((s) => s.linkedAssetId === asset.id)) continue;
    const host = slides.find((s) => s.layout === "metrics-callout" && !s.linkedAssetId);
    if (host) host.linkedAssetId = asset.id;
  }

  // Images can't be sent to the model; add them as slides before the closing slide.
  const images = brief.files.filter((f) => f.role === "media" && f.objectUrl);
  if (images.length > 0) {
    const imageSlides = images.map((m) => {
      const label = m.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ").trim();
      return {
        section: "VISUAL",
        title: label,
        subtitle: "",
        bullets: [],
        speakerNotes: "",
        topicKeywords: label.toLowerCase().split(/\s+/).filter((w) => w.length > 2).slice(0, 4),
        layout: "image" as const,
        imageUrl: m.objectUrl,
      };
    });
    slides.splice(Math.max(1, slides.length - 1), 0, ...imageSlides);
  }

  const deck: PitchDeck = {
    id: deckId,
    title: clip(outline.title, 120) || brief.title || "Untitled Pitch",
    occasion: clip(outline.occasion, 80) || brief.occasion || "Live Pitch",
    updatedAt: new Date().toISOString().slice(0, 10),
    sourceFormat: "BRIEF",
    slides: slides.map((s, idx) => ({
      ...s,
      id: `${deckId}-s${idx}`,
      index: idx,
      code: String(idx + 1).padStart(2, "0"),
    })),
    assets,
    brief: storeBrief(brief, "llm"),
  };
  return { deck, warnings };
}

export const llmGenerator: DeckGenerator = {
  id: "llm",
  label: "AI draft",
  description: "Claude writes the slides from your brief and files.",
  generate: async (brief, options) => {
    // Blob URLs mean nothing on the server; send everything else.
    const payload = { ...brief, files: brief.files.map(({ objectUrl: _drop, ...rest }) => rest) };
    let failure: string;
    try {
      const res = await fetch("/api/generate-deck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief: payload }),
        signal: options?.signal,
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.outline) return deckFromOutline(body.outline as DeckOutline, brief);
      failure = body.error ?? `HTTP ${res.status}`;
    } catch (e) {
      if (options?.signal?.aborted) throw e;
      failure = e instanceof Error ? e.message : "network error";
    }

    // Never leave the user empty-handed: fall back to the rule-based draft.
    const fallback = buildTemplateDeck(brief);
    fallback.warnings.unshift(`AI drafting failed (${failure}), so a template draft was used instead.`);
    return fallback;
  },
};
