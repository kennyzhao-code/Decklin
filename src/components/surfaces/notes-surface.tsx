"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadSession, saveSession, type SessionNotes, type SessionRecord, type Utterance } from "@/lib/session/types";

interface NotesSurfaceProps {
  sessionId: string;
}

/** Post-session notes: what was said per slide, what was asked, what was promised. */
export function NotesSurface({ sessionId }: NotesSurfaceProps) {
  const router = useRouter();
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [notes, setNotes] = useState<SessionNotes | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const found = loadSession(sessionId);
    setSession(found);
    setNotes(found?.notes ?? null);
  }, [sessionId]);

  const generate = useCallback(async (record: SessionRecord) => {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(record),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? "Notes request failed.");
      const generated = payload as SessionNotes;
      setNotes(generated);
      saveSession({ ...record, notes: generated });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerating(false);
    }
  }, []);

  // The notes are the page. Arriving with speech and no notes generates them;
  // a session already written up is shown as stored.
  useEffect(() => {
    if (session && !session.notes && session.utterances.length > 0) void generate(session);
  }, [session, generate]);

  const markdown = useMemo(() => (notes && session ? toMarkdown(session, notes) : ""), [notes, session]);

  // The presenter corrects the model before sending anything; edits persist.
  const patchNotes = useCallback(
    (patch: Partial<SessionNotes>) => {
      if (!session || !notes) return;
      const next = { ...notes, ...patch };
      setNotes(next);
      saveSession({ ...session, notes: next });
    },
    [notes, session],
  );

  const copy = async (what: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1500);
  };

  if (!session) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-16">
        <p className="font-mono text-sm">No session with id {sessionId}. It may have been recorded in another browser.</p>
        <Button className="mt-4" onClick={() => router.push("/")}>Back to decks</Button>
      </main>
    );
  }

  const durationMin = session.endedAt
    ? Math.max(1, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000))
    : null;

  const downloadTranscript = () => {
    const lines = session.utterances.map(
      (u) => `[${stamp(u.at)}] [${u.slideIndex + 1}. ${u.slideTitle}] ${who(u)}: ${u.text}`
    );
    const header = `${session.deckTitle} — transcript\n${new Date(session.startedAt).toLocaleString()}\n\n`;
    const blob = new Blob([header + lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `transcript-${session.startedAt.slice(0, 10)}-${session.id.slice(0, 6)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openQuestions = notes?.questions.filter((q) => !q.answered).length ?? 0;

  return (
    <main className="min-h-screen bg-paper-subtle px-6 py-10">
      <article className="mx-auto max-w-3xl rounded-lg border border-rule bg-paper px-10 py-9">
      <button
        type="button"
        onClick={() => router.push(`/studio/${session.deckId}`)}
        className="mb-6 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-ink-subtle hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to studio
      </button>

      <h1 className="font-display text-3xl font-bold tracking-tight text-ink">{session.deckTitle}</h1>
      <p className="mt-1 font-mono text-[11px] uppercase tracking-wider text-ink-subtle">
        {new Date(session.startedAt).toLocaleString()}
        {durationMin ? ` · ${durationMin} min` : ""} · {session.utterances.length} lines · {session.source}
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        {notes && (
          <>
            <Button onClick={() => copy("notes", markdown)}>
              {copied === "notes" ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              Copy notes
            </Button>
            <Button
              variant="outline"
              onClick={() => copy("email", `Subject: ${notes.emailDraft.subject}\n\n${notes.emailDraft.body}`)}
            >
              {copied === "email" ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              Copy follow-up email
            </Button>
          </>
        )}
        <Button variant="outline" onClick={downloadTranscript}>
          <Download className="mr-2 h-4 w-4" />
          Download transcript
        </Button>
        {notes && (
          <Button variant="outline" onClick={() => generate(session)} disabled={generating}>
            {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
            Regenerate
          </Button>
        )}
      </div>

      {error && <p className="mt-4 border border-red-500/40 bg-red-500/10 p-3 font-mono text-xs text-red-500">{error}</p>}

      {notes ? (
        <div className="mt-8 space-y-8">
          <Section title="Summary">
            <textarea
              value={notes.summary}
              onChange={(e) => patchNotes({ summary: e.target.value })}
              rows={3}
              className="w-full resize-y rounded-md border border-rule bg-paper-subtle p-3 text-sm leading-relaxed text-ink"
            />
          </Section>

          <Section title="By slide">
            {notes.bySlide.map((s) => (
              <div key={`${s.slideIndex}-${s.slideTitle}`} className="mb-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">
                  {String(s.slideIndex + 1).padStart(2, "0")} · {s.slideTitle}
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm leading-relaxed text-ink">
                  {s.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>

          <Section title={openQuestions ? `Questions — ${openQuestions} unanswered` : "Questions"}>
            {notes.questions.length === 0 ? (
              <p className="text-sm text-ink-muted">Nothing was asked.</p>
            ) : (
              notes.questions.map((q) => (
                <div
                  key={q.question}
                  className={
                    q.answered
                      ? "mb-3"
                      : "mb-3 rounded-md border-l-2 border-cobalt bg-cobalt-soft px-3 py-2"
                  }
                >
                  {!q.answered && (
                    <span className="mb-1 inline-block rounded-sm bg-cobalt px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-cobalt-foreground">
                      Unanswered
                    </span>
                  )}
                  <p className="text-sm font-semibold text-ink">{q.question}</p>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">{q.slideTitle}</p>
                  {q.answer && <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">{q.answer}</p>}
                </div>
              ))
            )}
          </Section>

          <ListSection title="Objections" items={notes.objections} />
          <ListSection title="Commitments" items={notes.commitments} />
          <ListSection title="Decisions" items={notes.decisions} />

          <Section title="Follow-up email">
            <p className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">{notes.emailDraft.subject}</p>
            <textarea
              value={notes.emailDraft.body}
              onChange={(e) => patchNotes({ emailDraft: { ...notes.emailDraft, body: e.target.value } })}
              rows={12}
              className="mt-2 w-full resize-y rounded-md border border-rule bg-paper-subtle p-3 text-sm leading-relaxed text-ink"
            />
          </Section>
        </div>
      ) : generating ? (
        <p className="mt-10 inline-flex items-center gap-2 font-mono text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Writing up the session…
        </p>
      ) : (
        <p className="mt-10 font-mono text-sm text-ink-muted">
          {session.utterances.length === 0
            ? "This session captured no speech, so there is nothing to write up."
            : "Notes could not be generated. Use Regenerate, or read the transcript below."}
        </p>
      )}

      {session.utterances.length > 0 && (
        <div className="mt-10">
          <Section title={`Transcript (${session.utterances.length} lines)`}>
            {groupBySlide(session.utterances).map((g) => (
              <div key={g.key} className="mb-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">
                  {String(g.slideIndex + 1).padStart(2, "0")} · {g.slideTitle}
                </p>
                <ul className="mt-1 space-y-1 text-sm leading-relaxed text-ink">
                  {g.lines.map((u) => (
                    <li key={u.id} className="flex gap-3">
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-subtle pt-0.5">{stamp(u.at)}</span>
                      <span>
                        {u.role !== "unknown" && <span className="mr-1 font-semibold">{who(u)}:</span>}
                        {u.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>
        </div>
      )}
      </article>
    </main>
  );
}

/** mm:ss since the session started. */
function stamp(ms: number) {
  const mins = String(Math.floor(ms / 60000)).padStart(2, "0");
  const secs = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  return `${mins}:${secs}`;
}

const who = (u: Utterance) => (u.role === "presenter" ? "You" : u.role === "room" ? "Room" : "Speaker");

/** Consecutive lines said on the same slide, in order (a slide revisited later gets a new group). */
function groupBySlide(utterances: Utterance[]) {
  const groups: { key: string; slideIndex: number; slideTitle: string; lines: Utterance[] }[] = [];
  for (const u of utterances) {
    const last = groups[groups.length - 1];
    if (last && last.slideIndex === u.slideIndex) last.lines.push(u);
    else groups.push({ key: u.id, slideIndex: u.slideIndex, slideTitle: u.slideTitle, lines: [u] });
  }
  return groups;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 border-b border-rule pb-1 font-display text-lg font-bold tracking-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

function ListSection({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Section title={title}>
      <ul className="list-disc pl-5 text-sm leading-relaxed text-ink">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </Section>
  );
}

function toMarkdown(session: SessionRecord, notes: SessionNotes): string {
  const lines = [
    `# ${session.deckTitle} — session notes`,
    `${new Date(session.startedAt).toLocaleString()}`,
    "",
    notes.summary,
    "",
    "## By slide",
    ...notes.bySlide.flatMap((s) => [
      `### ${s.slideIndex + 1}. ${s.slideTitle}`,
      ...s.points.map((p) => `- ${p}`),
      "",
    ]),
    "## Questions",
    ...notes.questions.map(
      (q) => `- **${q.question}** (${q.slideTitle}) — ${q.answered ? q.answer ?? "answered" : "OPEN"}`,
    ),
    "",
  ];
  const block = (title: string, items: string[]) =>
    items.length ? [`## ${title}`, ...items.map((i) => `- ${i}`), ""] : [];
  lines.push(
    ...block("Objections", notes.objections),
    ...block("Commitments", notes.commitments),
    ...block("Decisions", notes.decisions),
    "## Follow-up email",
    `**${notes.emailDraft.subject}**`,
    "",
    notes.emailDraft.body,
  );
  return lines.join("\n");
}
