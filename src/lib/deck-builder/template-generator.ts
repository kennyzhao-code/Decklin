import type { PitchAsset, PitchDeck, PitchSlide, SlideStat } from "@/lib/pitch-data";
import type {
  DeckGenerationResult,
  DeckGenerator,
  PitchBrief,
  SourceFile,
  StoredBrief,
} from "./types";

/**
 * Rule-based generator. No AI: it structures what the user gave us.
 * - Markdown/text context: each heading section becomes a slide (bullets = list items).
 * - Metrics CSVs: each becomes a spreadsheet asset; the first feeds a stat-callout slide.
 * - Images: become image slides.
 * - Nothing usable: a standard pitch outline with placeholders.
 */

const MAX_BODY_SLIDES = 12;
const MAX_BULLETS = 5;
const MAX_STATS = 3;

const DEFAULT_OUTLINE: { section: string; title: string; keywords: string[] }[] = [
  { section: "PROBLEM", title: "The problem", keywords: ["problem", "pain", "why"] },
  { section: "SOLUTION", title: "Our solution", keywords: ["solution", "product", "what we built"] },
  { section: "MARKET", title: "Market opportunity", keywords: ["market", "opportunity", "size"] },
  { section: "TRACTION", title: "Traction", keywords: ["traction", "metrics", "growth", "numbers"] },
  { section: "BUSINESS MODEL", title: "Business model", keywords: ["pricing", "business model", "revenue"] },
  { section: "TEAM", title: "Team", keywords: ["team", "founders", "people"] },
];

const METRICS_TITLE = /traction|metric|numbers|growth|kpi|results|data/i;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "asset";

const prettyName = (fileName: string) =>
  fileName.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ").trim();

const keywordsFrom = (title: string) =>
  Array.from(
    new Set(
      title
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2)
    )
  ).slice(0, 5);

interface Section {
  title: string;
  subtitle: string;
  bullets: string[];
  notes: string;
}

/** Split Markdown into sections at the most common heading level (## preferred, then #). */
export function markdownSections(text: string): { docTitle?: string; sections: Section[] } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const h1 = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, "").trim();
  const hasH2 = lines.some((l) => /^##\s+/.test(l));
  const splitAt = hasH2 ? /^##\s+/ : /^#\s+/;

  const sections: Section[] = [];
  let current: { title: string; body: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const bullets: string[] = [];
    const paras: string[] = [];
    for (const raw of current.body) {
      const l = raw.trim();
      if (!l || /^#{1,6}\s/.test(l) || l === "---") continue;
      const m = l.match(/^(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (m) bullets.push(m[1].replace(/\*\*|__/g, ""));
      else paras.push(l.replace(/\*\*|__/g, ""));
    }
    sections.push({
      title: current.title,
      subtitle: clip(paras[0] ?? "", 200),
      bullets: bullets.slice(0, MAX_BULLETS).map((b) => clip(b, 140)),
      notes: clip(paras.slice(1).join(" "), 600),
    });
  };

  for (const line of lines) {
    if (splitAt.test(line)) {
      flush();
      current = { title: line.replace(splitAt, "").trim(), body: [] };
    } else if (current) {
      current.body.push(line);
    }
  }
  flush();

  // A file with no headings at all: one section from its paragraphs/bullets.
  if (sections.length === 0 && text.trim()) {
    current = { title: h1 ?? "Overview", body: lines };
    flush();
  }

  // With ## sections, the # heading is the document title (returned separately), not a slide.
  return { docTitle: h1, sections };
}

const parseNumber = (cell: string): number | null => {
  const n = Number(cell.replace(/[$€£,%\s]/g, ""));
  return cell.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** Up to 3 stats from a metrics table: label = first column, value = last filled cell. */
export function statsFromTable(file: SourceFile): SlideStat[] {
  const table = file.table;
  if (!table) return [];
  const stats: SlideStat[] = [];
  for (const row of table.rows) {
    if (stats.length >= MAX_STATS) break;
    const filled = row.map((c, i) => ({ c, i })).filter(({ c, i }) => i > 0 && c !== "");
    if (!row[0] || filled.length === 0) continue;
    const last = filled[filled.length - 1];
    const prev = filled[filled.length - 2];
    let delta: string | undefined;
    const a = prev ? parseNumber(prev.c) : null;
    const b = parseNumber(last.c);
    const vs = `vs ${table.headers[prev?.i ?? 0] || "prev"}`;
    if (a !== null && b !== null && prev && /%\s*$/.test(prev.c) && /%\s*$/.test(last.c)) {
      // Both are percentages: report the change in points, not percent of percent.
      const pts = Math.round((b - a) * 10) / 10;
      delta = `${pts >= 0 ? "+" : ""}${pts} pts ${vs}`;
    } else if (a !== null && b !== null && a !== 0) {
      const pct = Math.round(((b - a) / Math.abs(a)) * 100);
      delta = `${pct >= 0 ? "+" : ""}${pct}% ${vs}`;
    }
    stats.push({ label: clip(row[0].toUpperCase(), 24), value: clip(last.c, 12), delta });
  }
  return stats;
}

export function metricsAssets(files: SourceFile[], deckId: string): PitchAsset[] {
  const used = new Set<string>();
  return files.map((f, idx) => {
    let key = idx === 0 ? "metrics" : slug(f.name);
    while (used.has(key)) key = `${key}-${idx}`;
    used.add(key);
    const headers = (f.table?.headers ?? []).slice(0, 5);
    while (headers.length < 5) headers.push("");
    const name = prettyName(f.name);
    return {
      id: `${deckId}-metrics-${idx}`,
      key,
      title: name,
      kind: "spreadsheet",
      openBehavior: "overlay",
      voiceAliases: Array.from(
        new Set(idx === 0 ? ["metrics", "numbers", "the sheet", name.toLowerCase()] : [name.toLowerCase()])
      ),
      url: "",
      notes: `Built from ${f.name}${f.table && f.table.rows.length >= 200 ? " (first 200 rows)" : ""}.`,
      spreadsheetHeaders: headers as [string, string, string, string, string],
      spreadsheetRows: (f.table?.rows ?? []).map((r) => ({
        col1: r[0] ?? "",
        col2: r[1] ?? "",
        col3: r[2] ?? "",
        col4: r[3] ?? "",
        col5: r[4] ?? "",
      })),
    };
  });
}

type Draft = Omit<PitchSlide, "id" | "index" | "code">;

export function storeBrief(brief: PitchBrief, generatedBy: string): StoredBrief {
  return {
    ...brief,
    // Blob URLs die with the tab, so they are not saved.
    files: brief.files.map(({ objectUrl: _drop, ...rest }) => rest),
    generatedBy,
    generatedAt: new Date().toISOString(),
  };
}

export function buildTemplateDeck(brief: PitchBrief): DeckGenerationResult {
  const deckId = `deck-${Date.now().toString(36)}`;
  const warnings: string[] = [];

  const metricsFiles = brief.files.filter((f) => f.role === "metrics");
  const contextFiles = brief.files.filter((f) => f.role === "context");
  const mediaFiles = brief.files.filter((f) => f.role === "media" && f.objectUrl);

  for (const f of brief.files) {
    if (f.unreadableReason) warnings.push(`${f.name}: ${f.unreadableReason}`);
    else if (f.truncated) warnings.push(`${f.name}: only the first 50,000 characters were used.`);
    if (f.role === "metrics" && (!f.table || f.table.rows.length === 0)) {
      warnings.push(`${f.name}: no table rows found, so it was not added as a metrics sheet.`);
    }
  }

  const usableMetrics = metricsFiles.filter((f) => f.table && f.table.rows.length > 0);
  const assets = metricsAssets(usableMetrics, deckId);
  const primaryMetrics = assets[0];
  const stats = usableMetrics[0] ? statsFromTable(usableMetrics[0]) : [];

  // Context sections from Markdown/text.
  let docTitle: string | undefined;
  const sections: Section[] = [];
  for (const f of contextFiles) {
    if (!f.text) continue;
    if (f.name.toLowerCase().endsWith(".json")) {
      sections.push({
        title: prettyName(f.name),
        subtitle: "Attached JSON context",
        bullets: [],
        notes: clip(f.text, 600),
      });
      continue;
    }
    const parsed = markdownSections(f.text);
    docTitle ??= parsed.docTitle;
    sections.push(...parsed.sections);
  }

  const title = brief.title.trim() || docTitle || "Untitled Pitch";
  const occasion = brief.occasion.trim() || "Live Pitch";
  const audienceLine = brief.audience.trim() ? `For ${brief.audience.trim()}` : "";

  const drafts: Draft[] = [];

  drafts.push({
    section: "OPENING",
    title,
    subtitle: clip(brief.goal.trim() || audienceLine || "Add your one-line pitch here.", 200),
    bullets: [],
    stats: [],
    speakerNotes: [audienceLine, brief.notes.trim()].filter(Boolean).join(". ").slice(0, 600),
    topicKeywords: ["opening", "intro", "start"],
    layout: "cover",
  });

  let metricsPlaced = false;
  const body: Draft[] =
    sections.length > 0
      ? sections.map((s) => ({
          section: clip(s.title.toUpperCase(), 32),
          title: s.title,
          subtitle: s.subtitle,
          bullets: s.bullets,
          stats: [],
          speakerNotes: s.notes,
          topicKeywords: keywordsFrom(s.title),
          layout: "thesis",
        }))
      : DEFAULT_OUTLINE.map((o) => ({
          section: o.section,
          title: o.title,
          subtitle: "",
          bullets: ["Add a key point", "Add supporting detail"],
          stats: [],
          speakerNotes: "",
          topicKeywords: o.keywords,
          layout: "thesis",
        }));

  if (sections.length === 0 && contextFiles.length === 0) {
    warnings.push("No context files were added, so the deck uses a standard pitch outline with placeholders.");
  }

  if (body.length > MAX_BODY_SLIDES) {
    warnings.push(`Context had ${body.length} sections; only the first ${MAX_BODY_SLIDES} became slides.`);
    body.length = MAX_BODY_SLIDES;
  }

  // Attach metrics to the first slide that sounds like numbers.
  if (primaryMetrics) {
    const target = body.find((d) => METRICS_TITLE.test(d.title));
    if (target) {
      target.layout = "metrics-callout";
      target.stats = stats;
      target.linkedAssetId = primaryMetrics.id;
      target.topicKeywords = Array.from(new Set([...target.topicKeywords, "metrics", "numbers"]));
      metricsPlaced = true;
    }
  }

  drafts.push(...body);

  if (primaryMetrics && !metricsPlaced) {
    drafts.push({
      section: "METRICS",
      title: "Key metrics",
      subtitle: `Say "pull up the metrics" to open ${primaryMetrics.title}.`,
      bullets: [],
      stats,
      speakerNotes: "Open the metrics sheet and walk through the top rows, then return to the slides.",
      topicKeywords: ["metrics", "numbers", "traction", "data"],
      linkedAssetId: primaryMetrics.id,
      layout: "metrics-callout",
    });
  }

  for (const m of mediaFiles) {
    const label = prettyName(m.name);
    drafts.push({
      section: "VISUAL",
      title: label,
      subtitle: "",
      bullets: [],
      speakerNotes: "",
      topicKeywords: keywordsFrom(label),
      layout: "image",
      imageUrl: m.objectUrl,
    });
  }

  drafts.push({
    section: "CLOSE",
    title: "Questions?",
    subtitle: brief.goal.trim() ? clip(brief.goal.trim(), 200) : "Thank you.",
    bullets: [],
    speakerNotes: "",
    topicKeywords: ["questions", "close", "end", "thank you", "ask"],
    layout: "cover",
  });

  const slides: PitchSlide[] = drafts.map((d, idx) => ({
    ...d,
    id: `${deckId}-s${idx}`,
    index: idx,
    code: String(idx + 1).padStart(2, "0"),
  }));

  const deck: PitchDeck = {
    id: deckId,
    title,
    occasion,
    updatedAt: new Date().toISOString().slice(0, 10),
    sourceFormat: "BRIEF",
    slides,
    assets,
    brief: storeBrief(brief, "template"),
  };

  return { deck, warnings };
}

export const templateGenerator: DeckGenerator = {
  id: "template",
  label: "Template draft",
  description: "Structures your files into slides by rule. No AI yet.",
  generate: async (brief) => buildTemplateDeck(brief),
};
