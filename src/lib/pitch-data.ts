export type SlideLayoutType =
  | "cover"
  | "thesis"
  | "metrics-callout"
  | "html-artifact"
  | "image";

export interface SlideStat {
  label: string;
  value: string;
  delta?: string;
}

export interface PitchSlide {
  id: string;
  index: number;
  code: string;
  section: string;
  title: string;
  subtitle: string;
  bullets: string[];
  stats?: SlideStat[];
  speakerNotes: string;
  topicKeywords: string[];
  linkedAssetId?: string;
  layout: SlideLayoutType;
  imageUrl?: string;
  htmlSnippet?: string;
}

export type AssetKind = "spreadsheet" | "demo" | "web-tab" | "video";
export type AssetOpenBehavior = "overlay" | "popup";

export interface SpreadsheetRow {
  col1: string;
  col2: string;
  col3: string;
  col4: string;
  col5: string;
}

export interface PitchAsset {
  id: string;
  key: string;
  title: string;
  kind: AssetKind;
  openBehavior: AssetOpenBehavior;
  voiceAliases: string[];
  url: string;
  notes: string;
  spreadsheetHeaders?: [string, string, string, string, string];
  spreadsheetRows?: SpreadsheetRow[];
  videoUrl?: string;
}

export interface PitchDeck {
  id: string;
  title: string;
  occasion: string;
  updatedAt: string;
  sourceFormat: "STUDIO" | "JSON" | "MARKDOWN" | "HTML" | "IMAGES" | "PDF";
  slides: PitchSlide[];
  assets: PitchAsset[];
}

export interface CueTranscriptEntry {
  id: string;
  timestamp: string;
  utterance: string;
  toolCall: string;
  canUndo: boolean;
}

export function reindexSlides(slides: PitchSlide[]): PitchSlide[] {
  return slides.map((s, idx) => ({
    ...s,
    index: idx,
    code: String(idx + 1).padStart(2, "0"),
  }));
}

export function createBlankDeck(
  title = "Untitled Presentation",
  occasion = "Live Presentation"
): PitchDeck {
  const id = `deck-${Date.now().toString(36)}`;
  return {
    id,
    title,
    occasion,
    updatedAt: new Date().toISOString().slice(0, 10),
    sourceFormat: "STUDIO",
    assets: [],
    slides: [
      {
        id: `${id}-s1`,
        index: 0,
        code: "01",
        section: "OPENING",
        title,
        subtitle: "Add your opening thesis or agenda.",
        bullets: [
          "First talking point",
          "Second talking point",
        ],
        stats: [],
        speakerNotes: "Introduce topic and walk away from laptop.",
        topicKeywords: ["opening", "intro", "start"],
        layout: "cover",
      },
      {
        id: `${id}-s2`,
        index: 1,
        code: "02",
        section: "KEY DATA",
        title: "Core Findings & Metrics",
        subtitle: "Link a spreadsheet or external tab in the right-hand Asset Inspector.",
        bullets: [
          "Bind an external URL or CSV table to summon hands-free",
          "Say 'go back to the presentation' to close any open asset",
        ],
        stats: [
          { label: "METRIC A", value: "01", delta: "Baseline" },
          { label: "METRIC B", value: "02", delta: "Target" },
        ],
        speakerNotes: "Pull up bound spreadsheet if audience asks for raw numbers.",
        topicKeywords: ["data", "metrics", "numbers"],
        layout: "metrics-callout",
      },
    ],
  };
}

export const STARTER_DECKS: PitchDeck[] = [
  {
    id: "starter-product-review",
    title: "Podium — Seed Pitch",
    occasion: "Investor pitch",
    updatedAt: "2026-11-28",
    sourceFormat: "STUDIO",
    assets: [
      {
        id: "asset-q4-sheet",
        key: "metrics",
        title: "Q4 Operating Metrics Sheet",
        kind: "spreadsheet",
        openBehavior: "overlay",
        voiceAliases: ["metrics", "numbers", "spreadsheet", "revenue sheet"],
        url: "https://docs.google.com/spreadsheets",
        notes: "Inline CSV table rendered directly inside Stage Overlay.",
        spreadsheetHeaders: ["Metric", "Q1", "Q2", "Q3", "Q4"],
        spreadsheetRows: [
          {
            col1: "Monthly Active Teams",
            col2: "140",
            col3: "310",
            col4: "680",
            col5: "1,240",
          },
          {
            col1: "Net Retention",
            col2: "108%",
            col3: "116%",
            col4: "124%",
            col5: "131%",
          },
          {
            col1: "Gross Margin",
            col2: "68%",
            col3: "71%",
            col4: "75%",
            col5: "79%",
          },
          {
            col1: "Avg Setup Time",
            col2: "14m",
            col3: "9m",
            col4: "4m",
            col5: "90s",
          },
        ],
      },
      {
        id: "asset-live-demo",
        key: "demo",
        title: "Interactive Product Sandbox",
        kind: "demo",
        openBehavior: "overlay",
        voiceAliases: ["demo", "product demo", "walkthrough", "sandbox"],
        url: "https://example.org",
        notes: "Summoned when presenter says 'let's play the demo'.",
      },
    ],
    slides: [
      {
        id: "sr-01",
        index: 0,
        code: "01",
        section: "OVERVIEW",
        title: "Podium",
        subtitle: "The presentation runs itself while you talk to the room.",
        bullets: [
          "You speak; slides, spreadsheets and demos follow",
          "Every word in the room is tied to the slide on screen",
          "You leave with notes and a follow-up email already written",
        ],
        speakerNotes: "Open the pitch. Say you'll cover the problem, the numbers, then the demo.",
        topicKeywords: ["overview", "intro", "opening", "podium"],
        layout: "cover",
      },
      {
        id: "sr-02",
        index: 1,
        code: "02",
        section: "PROBLEM",
        title: "Presenting ties you to the laptop.",
        subtitle: "A clicker moves slides. It cannot open a spreadsheet or start a demo.",
        bullets: [
          "Walking the room means losing control of the screen",
          "Switching to a sheet or a demo breaks the flow every time",
          "Afterwards nobody remembers what was asked or promised",
        ],
        speakerNotes: "Keep it short. The pain is obvious; move to the numbers.",
        topicKeywords: ["problem", "pain", "clicker"],
        layout: "thesis",
      },
      {
        id: "sr-03",
        index: 2,
        code: "03",
        section: "TRACTION",
        title: "Retention and margin grew every quarter.",
        subtitle: 'Say "let me pull up our metrics" to open the sheet on screen.',
        bullets: [
          "1,240 active teams, up from 140 in Q1",
          "Net retention 131%, gross margin 79%",
          "Setup time down from 14 minutes to 90 seconds",
        ],
        stats: [
          { label: "ACTIVE TEAMS", value: "1,240", delta: "+82% QoQ" },
          { label: "NET RETENTION", value: "131%", delta: "+7 pts" },
        ],
        linkedAssetId: "asset-q4-sheet",
        speakerNotes: "Open the metrics sheet, walk the top two rows, then close it.",
        topicKeywords: ["metrics", "numbers", "retention", "margin", "traction"],
        layout: "metrics-callout",
      },
      {
        id: "sr-04",
        index: 3,
        code: "04",
        section: "DEMO",
        title: "See it run.",
        subtitle: 'Say "let\'s play the demo" and it starts.',
        bullets: [
          "No window switching, no walking back to the laptop",
          "Ask for anything registered on the deck by name",
        ],
        linkedAssetId: "asset-live-demo",
        speakerNotes: "Play the demo, then take questions from the room.",
        topicKeywords: ["demo", "walkthrough", "product"],
        layout: "thesis",
      },
    ],
  },
];
