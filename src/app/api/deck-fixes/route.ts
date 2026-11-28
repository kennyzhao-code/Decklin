import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { NextResponse } from "next/server";
import { z } from "zod";

/**
 * Turns what the room pushed back on into edits the slide editor can run.
 *
 * The notes pass already extracted objections and unanswered questions; this
 * pass decides which slide each one lands on and phrases the change as an
 * instruction for /api/edit-slide. Nothing is applied here — the presenter
 * approves each fix on the notes page.
 */
export const runtime = "nodejs";

const MODEL = "claude-opus-5-5";

const DeckFixSchema = z.object({
  fixes: z
    .array(
      z.object({
        slideIndex: z
          .number()
          .describe("Zero-based index into the slides list you were given. Never invent one."),
        concern: z
          .string()
          .describe("What the room actually said or asked, under 100 characters."),
        instruction: z
          .string()
          .describe(
            "One imperative slide edit, as a presenter would dictate it: 'add a bullet showing bottom-up market sizing'. Only set_title, set_subtitle, set_bullets, set_stats or set_notes work, so ask for content changes, never colors, layout or images.",
          ),
      }),
    )
    .describe("At most 4, ordered by how much the pitch suffered. Empty if the room raised nothing."),
});

const SYSTEM = `You turn what happened in a presentation into concrete slide edits for the presenter's deck.

You get the deck outline, the objections the room raised, the questions nobody answered, and what the presenter said on each slide.

Rules:
- One fix per real problem. If two hit the same slide, keep the sharper one.
- Pushback from the room outranks everything. An unanswered pricing question belongs on the pricing slide if there is one, otherwise on the slide nearest the topic.
- When nobody pushed back, work from what was said: a figure the presenter quoted that is missing from the slide, a claim the slide makes that they never supported, a slide they said almost nothing on, or a number they fumbled. Those are the fixes.
- Instructions must be content changes the editor supports: title, subtitle, bullets, stats (label/value/delta) or speaker notes. Never ask for colors, images, fonts or layout.
- Write the instruction so it stands alone, naming the figure or claim to add when the transcript gives one. "Add a bullet: self-serve churn is 4% monthly, enterprise under 1%" beats "address churn".
- Invent no data. If a number is needed that nobody said, ask for a speaker-note reminder to bring it.
- Speech recognition mangles numbers ("103 per 30%"). Read for intent, and if a figure on screen was misspoken, that is worth a speaker note.
- Return an empty list rather than filler.`;

let client: Anthropic | null = null;
function getClient() {
  const apiKey = process.env.TERMINALX26_API_KEY;
  if (!apiKey) return null;
  client ??= new Anthropic({ apiKey });
  return client;
}

interface FixRequest {
  deckTitle: string;
  slides: { index: number; title: string; bullets: string[] }[];
  objections: string[];
  openQuestions: string[];
  answeredQuestions: string[];
  /** What was actually said, so a rehearsal with no audience still yields fixes. */
  spokenBySlide: { index: number; title: string; said: string[] }[];
}

export async function POST(req: Request) {
  const anthropic = getClient();
  if (!anthropic) {
    return NextResponse.json(
      { error: "TERMINALX26_API_KEY is not set on the server. Add it to .env and restart." },
      { status: 503 },
    );
  }

  const body = (await req.json()) as FixRequest;
  if (!body?.slides?.length) {
    return NextResponse.json({ error: "No deck to fix." }, { status: 400 });
  }
  const spoken = body.spokenBySlide ?? [];
  if (!body.objections?.length && !body.openQuestions?.length && !spoken.length) {
    return NextResponse.json({ fixes: [] });
  }

  const prompt = [
    `Deck: ${body.deckTitle}`,
    "",
    "Slides:",
    ...body.slides.map((s) => `${s.index}. ${s.title}${s.bullets.length ? ` — ${s.bullets.join("; ")}` : ""}`),
    "",
    `Objections raised: ${body.objections?.length ? body.objections.map((o) => `"${o}"`).join(", ") : "none"}`,
    `Questions left unanswered: ${body.openQuestions?.length ? body.openQuestions.map((q) => `"${q}"`).join(", ") : "none"}`,
    `Questions answered in the room: ${body.answeredQuestions?.length ? body.answeredQuestions.map((q) => `"${q}"`).join(", ") : "none"}`,
    "",
    "What the presenter actually said, by slide:",
    ...spoken.map((s) => `${s.index}. ${s.title}: ${s.said.join(" ") || "(nothing)"}`),
  ].join("\n");

  try {
    const res = await anthropic.beta.messages.parse(
      {
        model: MODEL,
        max_tokens: 2000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { format: betaZodOutputFormat(DeckFixSchema) },
        system: SYSTEM,
        messages: [{ role: "user", content: prompt }],
      },
      { signal: req.signal, timeout: 30_000, maxRetries: 1 },
    );

    const parsed = res.parsed_output;
    if (!parsed) return NextResponse.json({ error: "Model returned no fixes." }, { status: 502 });
    // A hallucinated slide index would send an edit to the wrong slide.
    const valid = parsed.fixes.filter(
      (f) => Number.isInteger(f.slideIndex) && f.slideIndex >= 0 && f.slideIndex < body.slides.length,
    );
    return NextResponse.json({ fixes: valid });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Deck fix request failed." },
      { status: 502 },
    );
  }
}
