import { NextResponse } from "next/server";
import { roomSpeech, type SessionNotes, type SessionRecord } from "@/lib/session/types";

/**
 * One model pass at the end of a session: the slide-stamped transcript in,
 * structured notes and a follow-up email out. Nothing calls a model during the
 * talk — latency there would be paid on stage for no gain.
 */
const MODEL = "claude-sonnet-4-5";

const SYSTEM = `You write post-meeting notes for a presenter who just pitched.

Input is a transcript of everything said in the room. Each line carries slideIndex (copy it verbatim into your output; it is zero-based, never renumber it), the slide title in quotes, and a guessed speaker role: "presenter" is the one pitching, "room" is anyone else. Role tags are unreliable; treat a line that reads like a question from the audience as audience speech regardless of its tag.

Return ONLY JSON matching this shape, no prose, no markdown fence:
{
  "summary": "3 sentences max, what this meeting was and how it went",
  "bySlide": [{"slideIndex": 0, "slideTitle": "the slide title only, never the asset name", "points": ["what was actually said or claimed here"]}],
  "questions": [{"question": "...", "slideTitle": "...", "answered": true, "answer": "short answer given, or null"}],
  "objections": ["concerns or pushback raised, not phrased as questions"],
  "commitments": ["things the presenter promised to do or send"],
  "decisions": ["anything agreed during the session"],
  "emailDraft": {"subject": "...", "body": "a follow-up email from the presenter to the room: thanks, answers to open questions, promised items, next step"}
}

Rules: quote nothing that was not said. Leave an array empty rather than inventing entries. Keep every string under 200 characters except the email body. Skip slides where nothing of substance was said.`;

export async function POST(request: Request) {
  const apiKey = process.env.TERMINALX26_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "TERMINALX26_API_KEY is not set on the server. Add it to .env and restart." },
      { status: 503 },
    );
  }

  const session = (await request.json()) as SessionRecord;
  // Instructions to Decklin ("Decklin, make the title bigger") are how the deck
  // was driven, not what the meeting was about.
  const spoken = Array.isArray(session?.utterances) ? roomSpeech(session) : [];
  if (!spoken.length) {
    return NextResponse.json({ error: "This session captured no speech." }, { status: 400 });
  }

  const transcript = spoken
    .map((u) => {
      const mins = Math.floor(u.at / 60000);
      const secs = Math.floor((u.at % 60000) / 1000);
      const stamp = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      const where = u.assetTitle ? `${u.slideTitle}" showing "${u.assetTitle}` : u.slideTitle;
      return `[${stamp}] [slideIndex=${u.slideIndex} "${where}"] [${u.role}] ${u.text}`;
    })
    .join("\n");

  // A hung call would leave "Writing up the session…" on screen forever.
  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
    signal: AbortSignal.timeout(45_000),
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Deck: ${session.deckTitle}\nStarted: ${session.startedAt}\n\nTranscript:\n${transcript}`,
        },
        // Prefill the opening brace so the reply is JSON from the first token.
        { role: "assistant", content: "{" },
      ],
    }),
  });
  } catch {
    return NextResponse.json({ error: "Writing the notes took too long. Reload to try again." }, { status: 504 });
  }

  if (!res.ok) {
    // Status only: the raw API message can carry request details.
    return NextResponse.json({ error: `Notes request failed (${res.status}).` }, { status: 502 });
  }

  const payload = await res.json();
  const text: unknown = payload?.content?.[0]?.text;
  if (typeof text !== "string") {
    return NextResponse.json({ error: "Model returned no text." }, { status: 502 });
  }

  let parsed: Omit<SessionNotes, "generatedAt">;
  try {
    parsed = JSON.parse(`{${text}`) as Omit<SessionNotes, "generatedAt">;
  } catch {
    return NextResponse.json({ error: "Model returned malformed JSON." }, { status: 502 });
  }

  // Every field the page reads must exist: a reply missing one array used to blank the notes page
  // (and the home page) for that session from then on.
  const p = parsed as Partial<Omit<SessionNotes, "generatedAt">>;
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const notes: SessionNotes = {
    summary: typeof p.summary === "string" ? p.summary : "",
    bySlide: list<SessionNotes["bySlide"][number]>(p.bySlide).filter((s) => Array.isArray(s?.points)),
    questions: list(p.questions),
    objections: list(p.objections),
    commitments: list(p.commitments),
    decisions: list(p.decisions),
    emailDraft: { subject: String(p.emailDraft?.subject ?? ""), body: String(p.emailDraft?.body ?? "") },
    generatedAt: new Date().toISOString(),
  };
  return NextResponse.json(notes);
}
