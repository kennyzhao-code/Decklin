import type { PitchDeck, PitchSlide, ShapeElement, TextElement } from "@/lib/pitch-data";

/**
 * The 60-second pitch for Decklin, presented with Decklin. Follows the demo script:
 * opening → problem → product → voice demo → live edits → payoff → close.
 *
 * Slide 5 has a deliberate typo ("you're") and an oversized title, for the live-edit demo:
 * "Decklin, change the headline to Fix your slides while you practice" → "Decklin, make the
 * title smaller" → Undo / Redo in the Live edits sidebar.
 */

const COBALT = "#0047FF";
const INK = "#111827";
const MUTED = "#525866";
const SOFT = "#F1F3F7";
const TINT = "#EEF3FF";

const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  html: string,
  fontSize: number,
  opts: Partial<TextElement> = {}
): TextElement => ({
  id,
  type: "text",
  x,
  y,
  w,
  h,
  html,
  fontSize,
  fontFamily: "sans",
  color: INK,
  align: "left",
  verticalAlign: "top",
  ...opts,
});

const box = (id: string, x: number, y: number, w: number, h: number, fill: string): ShapeElement => ({
  id,
  type: "shape",
  shape: "rect",
  x,
  y,
  w,
  h,
  fill,
});

const label = (id: string, words: string) =>
  text(id, 6, 7, 60, 5, `<b>${words}</b>`, 14, { color: COBALT });

type SlideInput = Omit<PitchSlide, "index" | "code" | "bullets" | "subtitle" | "layout"> &
  Partial<Pick<PitchSlide, "subtitle">>;

const slide = (s: SlideInput, index: number): PitchSlide => ({
  subtitle: "",
  bullets: [],
  layout: "canvas",
  index,
  code: String(index + 1).padStart(2, "0"),
  ...s,
});

const SLIDES: SlideInput[] = [
  {
    id: "dk-01",
    section: "OPENING",
    title: "Decklin",
    background: COBALT,
    elements: [
      text("dk-01-title", 6, 28, 88, 22, "<b>Decklin</b>", 104, { fontFamily: "display", color: "#FFFFFF", verticalAlign: "bottom" }),
      text("dk-01-sub", 6, 52, 88, 10, "Your pitching companion. Just talk.", 34, { color: "#DCE6FF" }),
      text("dk-01-foot", 6, 84, 40, 6, "Built on VoiceOS", 16, { color: "#DCE6FF" }),
    ],
    speakerNotes:
      "If you're watching this, you've probably given a presentation before: a pitch to an investor, a demo for a customer, or a project for school. And you've probably been stuck in one of two places.",
    topicKeywords: ["opening", "intro", "start", "decklin"],
  },
  {
    id: "dk-02",
    section: "PROBLEM",
    title: "Presenting traps you behind the laptop",
    elements: [
      label("dk-02-label", "THE PROBLEM"),
      text("dk-02-title", 6, 13, 88, 14, "Presenting traps you behind the laptop.", 46, { fontFamily: "display" }),
      {
        id: "dk-02-scene",
        type: "image",
        x: 6,
        y: 30,
        w: 88,
        h: 62,
        src: "/demo/stage-problem.svg",
        alt: "A presenter on stage with a clicker; the laptop with the spreadsheet is left behind on the podium.",
        fit: "contain",
      },
      // Callouts sit on the white pills drawn in the illustration.
      text("dk-02-clicker", 59.9, 43.2, 21.1, 5.6, "<b>Forward and back. That's it.</b>", 17, { color: COBALT, align: "center", verticalAlign: "middle" }),
      text("dk-02-walk", 35.7, 83.9, 28.1, 5.6, "<b>Need a spreadsheet? Walk back.</b>", 17, { color: COBALT, align: "center", verticalAlign: "middle" }),
    ],
    speakerNotes:
      "Either you're behind your screen fumbling with keys, or you're limited by a clicker that only goes forward and back. What if an investor asks to see your metrics? What if you want to edit slides while you practice out loud? A clicker can't do any of that.",
    topicKeywords: ["problem", "clicker", "laptop", "pain"],
  },
  {
    id: "dk-03",
    section: "PRODUCT",
    title: "Bring a deck, or let AI build one. Then just talk.",
    elements: [
      label("dk-03-label", "MEET DECKLIN"),
      text("dk-03-title", 6, 13, 88, 16, "Bring a deck, or let AI build one. Then just talk.", 42, { fontFamily: "display" }),
      box("dk-03-c1", 6, 33, 27.3, 46, TINT),
      text("dk-03-c1-n", 8, 35, 10, 12, "<b>1</b>", 48, { fontFamily: "display", color: COBALT }),
      text("dk-03-c1-h", 8, 48, 23.3, 8, "<b>Upload or generate</b>", 24, { fontFamily: "display" }),
      text("dk-03-c1-b", 8, 57, 23.3, 20, "Import your slides, or turn notes and a metrics CSV into a draft.", 19, { color: MUTED }),
      box("dk-03-c2", 36.35, 33, 27.3, 46, TINT),
      text("dk-03-c2-n", 38.35, 35, 10, 12, "<b>2</b>", 48, { fontFamily: "display", color: COBALT }),
      text("dk-03-c2-h", 38.35, 48, 23.3, 8, "<b>Present by voice</b>", 24, { fontFamily: "display" }),
      text("dk-03-c2-b", 38.35, 57, 23.3, 20, "Change slides, pull up metrics, switch to Excel. No keys.", 19, { color: MUTED }),
      box("dk-03-c3", 66.7, 33, 27.3, 46, TINT),
      text("dk-03-c3-n", 68.7, 35, 10, 12, "<b>3</b>", 48, { fontFamily: "display", color: COBALT }),
      text("dk-03-c3-h", 68.7, 48, 23.3, 8, "<b>Walk out with notes</b>", 24, { fontFamily: "display" }),
      text("dk-03-c3-b", 68.7, 57, 23.3, 20, "Transcript, next steps and a follow-up email draft.", 19, { color: MUTED }),
      text("dk-03-foot", 6, 85, 60, 6, "Built on VoiceOS", 16, { color: MUTED }),
    ],
    speakerNotes:
      "That's where Decklin comes in: your personal pitching companion, built on VoiceOS. Upload an existing deck or use our AI generator to create one on the spot, then control everything with your voice.",
    topicKeywords: ["product", "solution", "how it works", "features"],
  },
  {
    id: "dk-04",
    section: "LIVE DEMO",
    title: "Just say it",
    linkedAssetId: "asset-decklin-metrics",
    elements: [
      label("dk-04-label", "LIVE DEMO"),
      text("dk-04-title", 6, 13, 88, 16, "Just say it.", 60, { fontFamily: "display" }),
      box("dk-04-b1", 6, 36, 56, 10, TINT),
      text("dk-04-t1", 8, 36, 52, 10, "“Decklin, next slide.”", 26, { color: COBALT, verticalAlign: "middle" }),
      box("dk-04-b2", 6, 49, 56, 10, TINT),
      text("dk-04-t2", 8, 49, 52, 10, "“Decklin, pull up the metrics.”", 26, { color: COBALT, verticalAlign: "middle" }),
      box("dk-04-b3", 6, 62, 56, 10, TINT),
      text("dk-04-t3", 8, 62, 52, 10, "“Decklin, open Excel.”", 26, { color: COBALT, verticalAlign: "middle" }),
      box("dk-04-b4", 6, 75, 56, 10, TINT),
      text("dk-04-t4", 8, 75, 52, 10, "“Back to the slides.”", 26, { color: COBALT, verticalAlign: "middle" }),
      text("dk-04-side", 67, 40, 27, 40, "No clicker.<br>No keyboard.<br>Just your voice.", 30, { fontFamily: "display", color: MUTED, verticalAlign: "middle" }),
    ],
    speakerNotes:
      "Let's take a look. Say: 'Decklin, next slide.' Then 'Decklin, pull up the metrics.' Then 'Decklin, open Excel.' Then 'Back to the slides.'",
    topicKeywords: ["demo", "voice", "commands", "example"],
  },
  {
    id: "dk-05",
    section: "PRACTICE",
    // Deliberate mistakes for the live-edit demo: the "you're" typo, an oversized title and a loud
    // yellow background. "Decklin, fix the typo and change the background to white" fixes them live.
    title: "Fix you're slides while you practice",
    background: "#FFE45C",
    elements: [
      label("dk-05-label", "PRACTICE OUT LOUD"),
      text("dk-05-title", 6, 13, 88, 30, "Fix you're slides while you practice.", 76, { fontFamily: "display" }),
      text(
        "dk-05-body",
        6,
        50,
        60,
        36,
        "<ul><li>“Decklin, change the headline to …”</li><li>“Decklin, make the title smaller.”</li><li>Undo and redo any edit.</li></ul>",
        24,
        { color: MUTED }
      ),
      box("dk-05-note", 70, 52, 24, 30, TINT),
      text("dk-05-note-t", 72, 54, 20, 26, "You only notice what to change once you say it out loud.", 20, { color: COBALT, verticalAlign: "middle" }),
    ],
    speakerNotes:
      "Decklin does more than present. When you practice, you only realize what needs to change once you speak out loud. Demo: 'Decklin, change the headline to Fix your slides while you practice.' Then 'Decklin, make the title smaller.' Then Undo and Redo in the sidebar.",
    topicKeywords: ["practice", "edit", "live edits", "rehearse"],
  },
  {
    id: "dk-06",
    section: "PAYOFF",
    title: "Decklin writes the follow-up for you",
    elements: [
      label("dk-06-label", "AFTER THE PITCH"),
      text("dk-06-title", 6, 13, 88, 14, "Decklin writes the follow-up for you.", 46, { fontFamily: "display" }),
      box("dk-06-a", 6, 33, 42, 25, SOFT),
      text("dk-06-a-h", 8.5, 36, 37, 9, "<b>Full transcript</b>", 28, { fontFamily: "display" }),
      text("dk-06-a-b", 8.5, 45, 37, 10, "Every word, grouped by slide.", 22, { color: MUTED }),
      box("dk-06-b", 52, 33, 42, 25, SOFT),
      text("dk-06-b-h", 54.5, 36, 37, 9, "<b>Meeting notes</b>", 28, { fontFamily: "display" }),
      text("dk-06-b-b", 54.5, 45, 37, 10, "Key points and questions asked.", 22, { color: MUTED }),
      box("dk-06-c", 6, 62, 42, 25, SOFT),
      text("dk-06-c-h", 8.5, 65, 37, 9, "<b>Next steps</b>", 28, { fontFamily: "display" }),
      text("dk-06-c-b", 8.5, 74, 37, 10, "Who promised what, and by when.", 22, { color: MUTED }),
      box("dk-06-d", 52, 62, 42, 25, TINT),
      text("dk-06-d-h", 54.5, 65, 37, 9, "<b>Follow-up email</b>", 28, { fontFamily: "display", color: COBALT }),
      text("dk-06-d-b", 54.5, 74, 37, 10, "Drafted and ready to send.", 22, { color: MUTED }),
    ],
    speakerNotes:
      "At the end of your presentation, Decklin gives you the full transcript, meeting notes and next steps, and even drafts a follow-up email.",
    topicKeywords: ["notes", "transcript", "follow up", "email", "payoff"],
  },
  {
    id: "dk-07",
    section: "CLOSE",
    title: "Decklin. Your pitching companion. Just talk.",
    background: COBALT,
    elements: [
      text("dk-07-title", 6, 26, 88, 22, "<b>Decklin.</b>", 104, { fontFamily: "display", color: "#FFFFFF", verticalAlign: "bottom" }),
      text("dk-07-sub", 6, 50, 88, 10, "Your pitching companion.", 38, { color: "#DCE6FF" }),
      text("dk-07-sub2", 6, 61, 88, 10, "<b>Just talk.</b>", 38, { color: "#FFFFFF" }),
    ],
    speakerNotes: "Decklin. Your pitching companion. Just talk.",
    topicKeywords: ["close", "end", "thank you", "closing"],
  },
];

/**
 * Bump when this deck changes in code: browsers that already saved it get the new version on
 * their next load (replacing their copy, live edits included). Deleted copies stay deleted.
 */
export const DECKLIN_PITCH_REVISION = 3;

export const DECKLIN_PITCH_DECK: PitchDeck = {
  id: "decklin-60s-pitch",
  title: "Decklin: 60-second pitch",
  occasion: "Hackathon pitch · 60 s",
  updatedAt: "2026-11-28",
  sourceFormat: "STUDIO",
  assets: [
    {
      id: "asset-decklin-metrics",
      key: "metrics",
      title: "Decklin by the numbers",
      kind: "spreadsheet",
      openBehavior: "overlay",
      voiceAliases: ["metrics", "numbers", "the numbers", "stats", "the sheet"],
      url: "",
      notes: "Timings measured in our own test runs. Replace with your latest numbers before pitching.",
      spreadsheetHeaders: ["What", "With Decklin", "Notes", "", ""],
      spreadsheetRows: [
        { col1: "Draft a pitch deck from notes + a CSV", col2: "~21 s", col3: "AI draft, measured in testing", col4: "", col5: "" },
        { col1: "Edit a slide by voice", col2: "2–4 s", col3: "Measured in testing", col4: "", col5: "" },
        { col1: "Change slides / open metrics", col2: "By voice", col3: "No clicker, no keyboard", col4: "", col5: "" },
        { col1: "After the pitch", col2: "Automatic", col3: "Transcript, notes, next steps, email draft", col4: "", col5: "" },
        { col1: "Team", col2: "5 people", col3: "Built at TerminalX 2026", col4: "", col5: "" },
      ],
    },
  ],
  slides: SLIDES.map(slide),
};
