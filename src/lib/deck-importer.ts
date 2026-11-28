import { PitchDeck, PitchSlide, SpreadsheetRow } from "@/lib/pitch-data";

export function parseCSVToRows(csvText: string): {
  headers: [string, string, string, string, string];
  rows: SpreadsheetRow[];
} {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return {
      headers: ["Metric", "Col 2", "Col 3", "Col 4", "Col 5"],
      rows: [],
    };
  }
  const splitLine = (line: string) =>
    line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));

  const h = splitLine(lines[0]);
  const headers: [string, string, string, string, string] = [
    h[0] || "Col 1",
    h[1] || "Col 2",
    h[2] || "Col 3",
    h[3] || "Col 4",
    h[4] || "Col 5",
  ];

  const rows: SpreadsheetRow[] = lines.slice(1).map((line) => {
    const cols = splitLine(line);
    return {
      col1: cols[0] ?? "",
      col2: cols[1] ?? "",
      col3: cols[2] ?? "",
      col4: cols[3] ?? "",
      col5: cols[4] ?? "",
    };
  });

  return { headers, rows };
}

export function parseFilesIntoDeck(
  files: FileList | File[],
  onComplete: (deck: PitchDeck) => void
) {
  const first = files[0];
  if (!first) return;
  const deckId = `deck-${Date.now().toString(36)}`;
  const cleanTitle = first.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

  // 1. Multiple image slides
  if (first.type.startsWith("image/")) {
    const slides: PitchSlide[] = Array.from(files).map((file, idx) => {
      const label = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      return {
        id: `${deckId}-img-${idx}`,
        index: idx,
        code: String(idx + 1).padStart(2, "0"),
        section: `SLIDE ${idx + 1}`,
        title: label,
        subtitle: `${Math.max(1, Math.round(file.size / 1024))} KB image slide`,
        bullets: [],
        speakerNotes: "",
        topicKeywords: label.toLowerCase().split(/\s+/).slice(0, 4),
        layout: "image",
        imageUrl: URL.createObjectURL(file),
      };
    });

    onComplete({
      id: deckId,
      title: cleanTitle,
      occasion: `${slides.length} Image Slides`,
      updatedAt: new Date().toISOString().slice(0, 10),
      sourceFormat: "IMAGES",
      slides,
      assets: [],
    });
    return;
  }

  // 2. HTML Artifact / Reveal-style sections
  if (first.name.endsWith(".html") || first.name.endsWith(".htm")) {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      const sectionMatches = Array.from(
        raw.matchAll(/<section[^>]*>([\s\S]*?)<\/section>/gi)
      );
      const chunks =
        sectionMatches.length > 0
          ? sectionMatches.map((m) => m[1])
          : [raw];

      const slides: PitchSlide[] = chunks.map((snippet, idx) => ({
        id: `${deckId}-html-${idx}`,
        index: idx,
        code: String(idx + 1).padStart(2, "0"),
        section: `ARTIFACT ${idx + 1}`,
        title: `${cleanTitle} — Slide ${idx + 1}`,
        subtitle: "Imported HTML presentation artifact",
        bullets: [],
        speakerNotes: "",
        topicKeywords: ["artifact", `slide ${idx + 1}`],
        layout: "html-artifact",
        htmlSnippet: snippet,
      }));

      onComplete({
        id: deckId,
        title: cleanTitle,
        occasion: "HTML Presentation",
        updatedAt: new Date().toISOString().slice(0, 10),
        sourceFormat: "HTML",
        slides,
        assets: [],
      });
    };
    reader.readAsText(first);
    return;
  }

  // 3. JSON or Markdown deck
  if (
    first.name.endsWith(".json") ||
    first.name.endsWith(".md") ||
    first.name.endsWith(".txt")
  ) {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? "");
      if (first.name.endsWith(".json")) {
        try {
          const parsed = JSON.parse(raw);
          const arr = Array.isArray(parsed)
            ? parsed
            : Array.isArray(parsed.slides)
            ? parsed.slides
            : [];
          if (arr.length > 0) {
            const slides: PitchSlide[] = arr.map(
              (s: Partial<PitchSlide>, idx: number) => ({
                id: `${deckId}-json-${idx}`,
                index: idx,
                code: String(idx + 1).padStart(2, "0"),
                section: s.section ?? `SLIDE ${idx + 1}`,
                title: s.title ?? `Slide ${idx + 1}`,
                subtitle: s.subtitle ?? "",
                bullets: Array.isArray(s.bullets) ? s.bullets : [],
                stats: s.stats ?? [],
                speakerNotes: s.speakerNotes ?? "",
                topicKeywords: Array.isArray(s.topicKeywords)
                  ? s.topicKeywords
                  : [],
                linkedAssetId: s.linkedAssetId,
                layout: s.layout ?? "thesis",
                htmlSnippet: s.htmlSnippet,
              })
            );

            onComplete({
              id: deckId,
              title: parsed.title ?? cleanTitle,
              occasion: parsed.occasion ?? "JSON Deck",
              updatedAt: new Date().toISOString().slice(0, 10),
              sourceFormat: "JSON",
              slides,
              assets: Array.isArray(parsed.assets) ? parsed.assets : [],
            });
            return;
          }
        } catch {
          // fallback to markdown split
        }
      }

      const blocks = raw
        .split(/\n---\n/)
        .map((b) => b.trim())
        .filter(Boolean);
      const slides: PitchSlide[] = (blocks.length > 0 ? blocks : [raw]).map(
        (block, idx) => {
          const lines = block
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean);
          const heading =
            lines.find((l) => l.startsWith("#"))?.replace(/^#+\s*/, "") ??
            lines[0] ??
            `Slide ${idx + 1}`;
          const bullets = lines
            .filter((l) => l.startsWith("-") || l.startsWith("*"))
            .map((l) => l.replace(/^[-*]\s*/, ""));
          const subtitle =
            lines.find(
              (l) =>
                !l.startsWith("#") && !l.startsWith("-") && !l.startsWith("*")
            ) ?? "";

          return {
            id: `${deckId}-md-${idx}`,
            index: idx,
            code: String(idx + 1).padStart(2, "0"),
            section: `SECTION ${idx + 1}`,
            title: heading,
            subtitle,
            bullets: bullets.length > 0 ? bullets : ["Imported from Markdown"],
            speakerNotes: "",
            topicKeywords: heading.toLowerCase().split(/\s+/).slice(0, 4),
            layout: idx === 0 ? "cover" : "thesis",
          };
        }
      );

      onComplete({
        id: deckId,
        title: cleanTitle,
        occasion: "Markdown Deck",
        updatedAt: new Date().toISOString().slice(0, 10),
        sourceFormat: "MARKDOWN",
        slides,
        assets: [],
      });
    };
    reader.readAsText(first);
    return;
  }

  // 4. PDF Deck Import — creates embedded PDF asset + structured slide placeholders
  const pdfBlobUrl = URL.createObjectURL(first);
  const pdfAssetId = `${deckId}-pdf-doc`;
  onComplete({
    id: deckId,
    title: cleanTitle,
    occasion: `PDF (${Math.max(1, Math.round(first.size / 1024))} KB)`,
    updatedAt: new Date().toISOString().slice(0, 10),
    sourceFormat: "PDF",
    assets: [
      {
        id: pdfAssetId,
        key: "pdf",
        title: `${first.name} (Full Document)`,
        kind: "web-tab",
        openBehavior: "overlay",
        voiceAliases: ["pdf", "document", "full deck"],
        url: pdfBlobUrl,
        notes: "Uploaded PDF rendered inside iframe viewer.",
      },
    ],
    slides: [
      {
        id: `${deckId}-p1`,
        index: 0,
        code: "01",
        section: "PDF DECK",
        title: cleanTitle,
        subtitle: `Uploaded ${first.name}. Open the bound PDF viewer or add slides in Studio.`,
        bullets: [
          `File: ${first.name}`,
          "Bound as 'pdf' stage asset for instant full-document viewing",
        ],
        linkedAssetId: pdfAssetId,
        speakerNotes: "",
        topicKeywords: ["pdf", "opening"],
        layout: "cover",
      },
    ],
  });
}
