import { chromium } from "playwright-core";
import { copyFile, mkdir } from "node:fs/promises";

const root = new URL("./public/", import.meta.url);
const origin = process.env.DECKLIN_URL ?? "http://127.0.0.1:3000";
const deckId = "example-fieldnote-seed";
const deckTitle = "Fieldnote: Seed Round";
const slideTitles = [
  "Fieldnote",
  "Superintendents lose six hours a week to paperwork.",
  "126 contractors pay us. None have left.",
];
const times = [0, 38_000, 69_000, 132_000];
const notes = {
  summary: "Fieldnote pitched a $3M seed round. It grew to 126 paying contractors and $68K MRR. The room asked how much growth came from new customers versus expansion.",
  bySlide: slideTitles.map((slideTitle, slideIndex) => ({
    slideIndex,
    slideTitle,
    points: [
      [
        "Fieldnote turns spoken site updates into daily reports.",
        "The team is raising $3M in seed funding.",
      ],
      [
        "Superintendents spend six hours a week on paperwork.",
        "Fieldnote brings time per report down to 30 seconds.",
      ],
      [
        "Paying contractors grew from 18 to 126.",
        "Net revenue retention reached 128%.",
      ],
    ][slideIndex],
  })),
  questions: [{
    question: "How much growth came from new customers versus expansion?",
    slideTitle: slideTitles[2],
    answered: false,
    answer: null,
  }],
  objections: [],
  commitments: ["Send the revenue breakdown after the pitch."],
  decisions: [],
  emailDraft: {
    subject: "Fieldnote seed round follow-up",
    body: "Thanks for joining our pitch. I’ll send a breakdown of new customer revenue and expansion MRR, along with the growth model we discussed.",
  },
  generatedAt: "2026-11-28T17:02:12.000Z",
};
const fix = {
  slideIndex: 2,
  slideTitle: slideTitles[2],
  concern: "How much growth came from new customers versus expansion?",
  instruction: "Add a speaker note to bring the Q4 breakdown of new customer revenue and expansion MRR.",
};
const session = {
  id: "fieldnote-demo",
  deckId,
  deckTitle,
  startedAt: "2026-11-28T17:00:00.000Z",
  endedAt: "2026-11-28T17:02:12.000Z",
  source: "deepgram",
  utterances: [
    {
      id: "u1", at: 71_000, text: "We grew to 126 paying contractors.",
      speaker: 0, role: "presenter", slideIndex: 2, slideTitle: slideTitles[2],
      assetTitle: null, addressedToAgent: false,
    },
    {
      id: "u2", at: 81_000, text: "Decklin, open the metrics.",
      speaker: 0, role: "presenter", slideIndex: 2, slideTitle: slideTitles[2],
      assetTitle: null, addressedToAgent: true,
    },
  ],
  actions: [],
  slideSpans: slideTitles.map((slideTitle, slideIndex) => ({
    slideIndex, slideTitle, from: times[slideIndex], to: times[slideIndex + 1],
  })),
  notes,
  deckFixes: [fix],
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ??
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
try {
  await mkdir(root, { recursive: true });
  await copyFile(new URL("../public/decklin-logo.png", import.meta.url), new URL("logo.png", root));

  const page = await browser.newPage({
    viewport: { width: 1440, height: 810 },
    timezoneId: "America/Toronto",
    deviceScaleFactor: 1.5,
  });
  await page.addInitScript((demoSession) => {
    localStorage.setItem("podium.sessions.v1", JSON.stringify([demoSession]));
  }, session);
  // Capture presentation mode without opening a live transcription connection.
  await page.route("**/api/deepgram-token", (route) => route.fulfill({ json: { token: "demo" } }));
  await page.routeWebSocket("wss://api.deepgram.com/**", () => {});
  const ready = async () => {
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.mouse.move(1438, 2);
  };
  const capture = async (name, target = page, options = {}) => {
    await ready();
    await target.screenshot({ path: new URL(name + ".png", root).pathname, animations: "disabled", ...options });
  };
  await page.goto(`${origin}/present/${deckId}`);
  await page.getByRole("heading", { name: "Fieldnote", exact: true }).waitFor();
  await capture("cover");
  await page.evaluate(() => window.__DECKLIN_MCP__.go_to_slide("traction"));
  await page.getByRole("heading", { name: slideTitles[2] }).waitFor();
  await capture("traction");
  await page.evaluate(() => window.__DECKLIN_MCP__.open_asset("metrics"));
  await page.getByText("Paying contractors", { exact: true }).waitFor();
  await capture("metrics");

  await page.goto(`${origin}/notes/${session.id}`);
  await page.getByRole("heading", { name: "Summary" }).waitFor();
  await capture("notes-detail", page, { clip: { x: 323, y: 82, width: 795, height: 620 } });
  await capture("pacing", page.locator("section").filter({ has: page.getByRole("heading", { name: /^Time per slide/ }) }));
  await capture("fix", page.locator("section").filter({ has: page.getByRole("heading", { name: "Fix the deck" }) }));
} finally {
  await browser.close();
}
