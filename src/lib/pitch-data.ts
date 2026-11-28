import type { StoredBrief } from "@/lib/deck-builder/types";
import { DECKLIN_PITCH_DECK } from "@/lib/decklin-pitch";

export type SlideLayoutType =
  | "cover"
  | "thesis"
  | "metrics-callout"
  | "html-artifact"
  | "image"
  | "canvas";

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
  /** Free-form elements, used when layout is "canvas" (the Google Slides-style editor). */
  elements?: SlideElement[];
  /** Canvas background color. */
  background?: string;
  /**
   * Animation played when moving forward onto this slide (and, reversed, when stepping back
   * off it). Missing means "none".
   */
  transition?: SlideTransition;
}

export type SlideTransition = "none" | "fade" | "push" | "zoom" | "wipe" | "flip";

export const SLIDE_TRANSITIONS: { value: SlideTransition; label: string; hint: string }[] = [
  { value: "none", label: "None", hint: "Cut straight to the slide" },
  { value: "fade", label: "Fade", hint: "Cross-fade between slides" },
  { value: "push", label: "Push", hint: "New slide pushes the old one aside" },
  { value: "zoom", label: "Zoom", hint: "Old slide zooms away, new one settles in" },
  { value: "wipe", label: "Wipe", hint: "New slide is revealed edge to edge" },
  { value: "flip", label: "Flip", hint: "Slide turns over like a card" },
];

/**
 * Canvas element geometry is in percent of the slide (0-100), so a slide looks the same at
 * any size. Font sizes are in px on a 1280px-wide slide and scale with the slide.
 * Array order is stacking order: later elements are drawn on top.
 */
interface SlideElementBase {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type CanvasFont = "sans" | "display" | "serif" | "mono";

export interface TextElement extends SlideElementBase {
  type: "text";
  /** Sanitized rich text: b/i/u/strong/em/br/div/p/span/ul/ol/li only. */
  html: string;
  fontSize: number;
  fontFamily: CanvasFont;
  color: string;
  align: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  fill?: string;
}

export interface ImageElement extends SlideElementBase {
  type: "image";
  src: string;
  alt: string;
  fit: "contain" | "cover";
}

export interface ShapeElement extends SlideElementBase {
  type: "shape";
  shape: "rect" | "ellipse";
  fill: string;
  stroke?: string;
}

export type SlideElement = TextElement | ImageElement | ShapeElement;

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
  sourceFormat: "STUDIO" | "JSON" | "MARKDOWN" | "HTML" | "IMAGES" | "PDF" | "BRIEF";
  slides: PitchSlide[];
  assets: PitchAsset[];
  /** Set when the deck was built from a brief, so it can be regenerated later. */
  brief?: StoredBrief;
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

/**
 * The example pitch used in Decklin's demo video: a made-up seed-stage startup with numbers that
 * agree across the slides, the metrics sheet and the Excel model the presenter switches to.
 */
export const EXAMPLE_DECK: PitchDeck = {
  id: "example-fieldnote-seed",
  title: "Fieldnote: Seed Round",
  occasion: "Investor pitch",
  updatedAt: "2026-11-28",
  sourceFormat: "STUDIO",
  assets: [
    {
      id: "asset-fieldnote-metrics",
      key: "metrics",
      title: "Fieldnote traction, 2026",
      kind: "spreadsheet",
      openBehavior: "overlay",
      voiceAliases: ["metrics", "traction", "numbers", "the numbers", "revenue"],
      url: "",
      notes: "Quarterly traction. The full model is in Excel.",
      spreadsheetHeaders: ["Metric", "Q1", "Q2", "Q3", "Q4"],
      spreadsheetRows: [
        { col1: "Paying contractors", col2: "18", col3: "41", col4: "77", col5: "126" },
        { col1: "MRR", col2: "$9K", col3: "$21K", col4: "$40K", col5: "$68K" },
        { col1: "Net revenue retention", col2: "112%", col3: "119%", col4: "124%", col5: "128%" },
        { col1: "Reports filed per week", col2: "640", col3: "1,900", col4: "4,300", col5: "8,100" },
        { col1: "Avg time per report", col2: "11 min", col3: "4 min", col4: "90 s", col5: "30 s" },
      ],
    },
  ],
  slides: [
    {
      id: "fn-01",
      index: 0,
      code: "01",
      section: "SEED ROUND",
      title: "Fieldnote",
      subtitle: "Daily site reports in 30 seconds. Superintendents talk, Fieldnote writes the report.",
      bullets: [],
      stats: [
        { label: "MRR", value: "$68K", delta: "+70% QoQ" },
        { label: "RAISING", value: "$3M", delta: "Seed" },
      ],
      speakerNotes: "Open with the one-liner, then go straight to the problem.",
      topicKeywords: ["fieldnote", "intro", "cover", "opening"],
      layout: "cover",
    },
    {
      id: "fn-02",
      index: 1,
      code: "02",
      section: "PROBLEM",
      title: "Superintendents lose six hours a week to paperwork.",
      subtitle: "Every US job site files a daily report. Most are typed up at night, from memory.",
      bullets: [
        "Reports are late, thin, or missing when a dispute happens",
        "The best people on site spend their evenings on forms",
        "Existing tools are forms on a phone, not less work",
      ],
      stats: [{ label: "HOURS LOST", value: "6 h", delta: "per superintendent, per week" }],
      speakerNotes: "Make the pain concrete: the evening paperwork.",
      topicKeywords: ["problem", "paperwork", "pain", "reports"],
      layout: "thesis",
    },
    {
      id: "fn-03",
      index: 2,
      code: "03",
      section: "TRACTION",
      title: "126 contractors pay us. None have left.",
      subtitle: "Grown from 18 to 126 paying contractors in 2026, almost all by word of mouth.",
      bullets: [
        "$68K MRR, up 70% last quarter",
        "128% net revenue retention: crews add more sites",
        "Report time down from 11 minutes to 30 seconds",
      ],
      stats: [
        { label: "MRR", value: "$68K", delta: "+70% QoQ" },
        { label: "NET RETENTION", value: "128%", delta: "0 churned" },
      ],
      linkedAssetId: "asset-fieldnote-metrics",
      speakerNotes: "Pull up the metrics sheet, then open the full model in Excel.",
      topicKeywords: ["traction", "metrics", "growth", "revenue", "retention"],
      layout: "metrics-callout",
    },
    {
      id: "fn-04",
      index: 3,
      code: "04",
      section: "PRODUCT",
      title: "Talk for 30 seconds. Get a finished report.",
      subtitle: "Walk the site, say what happened, and Fieldnote files it with photos, weather and crew hours.",
      bullets: [
        "Works offline and syncs when the site has signal",
        "Exports to Procore and the owner's own format",
        "Flags safety issues before they become claims",
      ],
      speakerNotes: "One sentence per feature; the demo carries it.",
      topicKeywords: ["product", "how it works", "features"],
      layout: "thesis",
    },
    {
      id: "fn-05",
      index: 4,
      code: "05",
      section: "THE ASK",
      title: "Raising $3M to reach 1,000 contractors.",
      subtitle: "18 months of runway to prove a repeatable sales motion in the Sun Belt.",
      bullets: [
        "Two field sales hires in Texas and Arizona",
        "Owner-facing reporting, the next upsell",
        "SOC 2 for enterprise general contractors",
      ],
      stats: [
        { label: "RAISING", value: "$3M", delta: "Seed" },
        { label: "TARGET", value: "1,000", delta: "contractors by 2028" },
      ],
      speakerNotes: "Close on the ask, then thank the room.",
      topicKeywords: ["ask", "raise", "funding", "closing", "investment"],
      layout: "cover",
    },
  ],
};

export const STARTER_DECKS: PitchDeck[] = [
  DECKLIN_PITCH_DECK,
  EXAMPLE_DECK,
  {
    id: "starter-product-review",
    title: "Q4 Product & Metrics Review",
    occasion: "Investor / Team Sync",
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
        title: "Q4 Product & Operating Review",
        subtitle:
          "Sample workspace deck — edit every slide in Studio or import your own PDF, Markdown, JSON, or image deck.",
        bullets: [
          "Edit titles, bullets, layouts, and HTML artifacts inline",
          "Register spreadsheets, demos, or popup browser tabs per deck",
          "Press Present to arm mic state and run hands-free",
        ],
        stats: [
          { label: "ACTIVE TEAMS", value: "1,240", delta: "+82% QoQ" },
          { label: "NET RETENTION", value: "131%", delta: "+7 pts" },
        ],
        speakerNotes: "Welcome the room, then advance to metrics.",
        topicKeywords: ["overview", "intro", "opening"],
        layout: "cover",
      },
      {
        id: "sr-02",
        index: 1,
        code: "02",
        section: "METRICS",
        title: "Retention and margin expanded every quarter.",
        subtitle:
          "Say \"I'll now go over our metrics\" in Present Mode to open the bound spreadsheet.",
        bullets: [
          "1,240 active teams across self-serve and enterprise",
          "Onboarding time dropped from 14 minutes to 90 seconds",
          "79% gross margin following Q4 runtime optimization",
        ],
        stats: [
          { label: "GROSS MARGIN", value: "79%", delta: "+11 pts YoY" },
          { label: "SETUP TIME", value: "90s", delta: "-89%" },
        ],
        linkedAssetId: "asset-q4-sheet",
        speakerNotes: "Open the metrics spreadsheet, walk through rows 1–3, then return to slides.",
        topicKeywords: ["metrics", "numbers", "retention", "margin"],
        layout: "metrics-callout",
      },
      {
        id: "sr-03",
        index: 2,
        code: "03",
        section: "LIVE DEMO",
        title: "End-to-end workflow walkthrough",
        subtitle:
          "Say \"Let's play the demo\" to foreground the bound interactive demo asset.",
        bullets: [
          "Zero manual window switching between deck and live app",
          "Supports both in-app iframe overlays and controlled popup tabs",
        ],
        linkedAssetId: "asset-live-demo",
        speakerNotes: "Trigger the live demo, then return for Q&A.",
        topicKeywords: ["demo", "walkthrough", "product"],
        layout: "thesis",
      },
      {
        id: "sr-04",
        index: 3,
        code: "04",
        section: "CUSTOM ARTIFACT",
        title: "Custom HTML / Component Artifact Slide",
        subtitle: "Slides can also render custom structured HTML markup directly.",
        bullets: [],
        speakerNotes: "Example of an HTML artifact slide authored in Studio.",
        topicKeywords: ["artifact", "architecture", "diagram"],
        layout: "html-artifact",
        htmlSnippet: `<div style="display:grid;grid-template-columns:repeat(3,1fr);border:1px solid currentColor;">
  <div style="padding:20px;border-right:1px solid currentColor;">
    <div style="font-family:monospace;font-size:11px;opacity:0.7;">01 // INPUT</div>
    <div style="font-size:22px;font-weight:700;margin-top:8px;">Natural Speech</div>
    <p style="font-size:14px;opacity:0.8;margin-top:8px;">Continuous mic stream active only during Present session.</p>
  </div>
  <div style="padding:20px;border-right:1px solid currentColor;">
    <div style="font-family:monospace;font-size:11px;opacity:0.7;">02 // CONTEXT</div>
    <div style="font-size:22px;font-weight:700;margin-top:8px;">Deck + Asset State</div>
    <p style="font-size:14px;opacity:0.8;margin-top:8px;">Agent inspects slide index, keywords, and registered URLs.</p>
  </div>
  <div style="padding:20px;background:#0047FF;color:#FFFFFF;">
    <div style="font-family:monospace;font-size:11px;">03 // EXECUTION</div>
    <div style="font-size:22px;font-weight:700;margin-top:8px;">MCP Stage Tools</div>
    <p style="font-size:14px;margin-top:8px;">Advances slides, opens spreadsheets, or plays demos.</p>
  </div>
</div>`,
      },
    ],
  },
];
