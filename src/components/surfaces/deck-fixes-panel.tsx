"use client";

import React, { useState } from "react";
import { Check, Loader2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePodium } from "@/context/podium-context";
import { applyOps, slideForModel } from "@/lib/live-edit/apply";
import { normalizeOp, type SlideEdit } from "@/lib/live-edit/schema";
import { roomSpeech, type DeckFix, type SessionNotes, type SessionRecord } from "@/lib/session/types";

interface DeckFixesPanelProps {
  session: SessionRecord;
  notes: SessionNotes;
  onPersist: (fixes: DeckFix[]) => void;
}

type FixState =
  | { kind: "idle" }
  | { kind: "applying" }
  | { kind: "applied"; summary: string }
  | { kind: "failed"; error: string };

/**
 * Optional last step: what the room pushed back on, turned into slide edits the
 * presenter can apply one at a time. Fixes run through the same /api/edit-slide
 * pipeline as voice editing, so an applied fix is a real change to the deck.
 */
export function DeckFixesPanel({ session, notes, onPersist }: DeckFixesPanelProps) {
  const { decks, updateSlide } = usePodium();
  const [fixes, setFixes] = useState<DeckFix[] | null>(session.deckFixes);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [states, setStates] = useState<Record<number, FixState>>({});

  const deck = decks.find((d) => d.id === session.deckId) ?? null;
  const raised = notes.objections.length + notes.questions.filter((q) => !q.answered).length;

  /** What the presenter said on each slide: the signal when the room stayed quiet. */
  const spokenBySlide = deck
    ? deck.slides.map((s, index) => ({
        index,
        title: s.title,
        said: roomSpeech(session).filter((u) => u.slideIndex === index).map((u) => u.text),
      }))
    : [];

  const suggest = async () => {
    if (!deck) return setError("That deck is no longer in this browser.");
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/deck-fixes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deckTitle: deck.title,
          slides: deck.slides.map((s, index) => ({ index, title: s.title, bullets: s.bullets })),
          objections: notes.objections,
          openQuestions: notes.questions.filter((q) => !q.answered).map((q) => q.question),
          answeredQuestions: notes.questions.filter((q) => q.answered).map((q) => q.question),
          spokenBySlide,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? "Could not suggest fixes.");
      // The model names a slide by index; carry the title it maps to today.
      const named: DeckFix[] = (payload.fixes as DeckFix[]).map((f) => ({
        ...f,
        slideTitle: deck.slides[f.slideIndex]?.title ?? `Slide ${f.slideIndex + 1}`,
      }));
      setFixes(named);
      onPersist(named);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const apply = async (fix: DeckFix, i: number) => {
    const live = decks.find((d) => d.id === session.deckId);
    const slide = live?.slides[fix.slideIndex];
    if (!live || !slide) {
      return setStates((s) => ({ ...s, [i]: { kind: "failed", error: "Slide no longer exists." } }));
    }
    setStates((s) => ({ ...s, [i]: { kind: "applying" } }));
    try {
      const res = await fetch("/api/edit-slide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instruction: fix.instruction,
          slide: slideForModel(slide),
          deckTitles: live.slides.map((s) => s.title),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.edit) throw new Error(body.error ?? `HTTP ${res.status}`);
      const edit = body.edit as SlideEdit;
      if (!edit.understood) throw new Error(edit.summary || "The editor could not make that change.");

      const result = applyOps(slide, edit.ops.map(normalizeOp));
      if (result.applied === 0) throw new Error(result.skipped[0] ?? "Nothing changed.");
      updateSlide(live.id, slide.id, result.patch);
      setStates((s) => ({ ...s, [i]: { kind: "applied", summary: edit.summary } }));
    } catch (e) {
      setStates((s) => ({
        ...s,
        [i]: { kind: "failed", error: e instanceof Error ? e.message : String(e) },
      }));
    }
  };

  // A rehearsal nobody attended still has weak slides; only a session with no
  // speech at all has nothing to work from.
  if (roomSpeech(session).length === 0 && !fixes?.length) return null;

  return (
    <section>
      <h2 className="mb-2 border-b border-rule pb-1 font-display text-lg font-bold tracking-tight text-ink">
        Fix the deck
      </h2>

      {!fixes ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink-muted">
            {raised > 0
              ? `The room raised ${raised} ${raised === 1 ? "thing" : "things"}. Turn them into slide edits.`
              : "Nobody pushed back. Find the weak slides from what you said instead."}
          </p>
          <Button variant="outline" onClick={suggest} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wrench className="mr-2 h-4 w-4" />}
            Suggest fixes
          </Button>
        </div>
      ) : fixes.length === 0 ? (
        <p className="text-sm text-ink-muted">Nothing in this session calls for a deck change.</p>
      ) : (
        <ul className="space-y-3">
          {fixes.map((fix, i) => {
            const state = states[i] ?? { kind: "idle" as const };
            return (
              <li key={`${fix.slideIndex}-${fix.instruction}`} className="rounded-md border border-rule p-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-ink-subtle">
                  {String(fix.slideIndex + 1).padStart(2, "0")} · {fix.slideTitle}
                </p>
                <p className="mt-1 text-sm text-ink-muted">&ldquo;{fix.concern}&rdquo;</p>
                <p className="mt-1 text-sm font-semibold text-ink">{fix.instruction}</p>

                <div className="mt-2 flex items-center gap-3">
                  {state.kind === "applied" ? (
                    <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-cobalt">
                      <Check className="h-3.5 w-3.5" />
                      {state.summary}
                    </span>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => apply(fix, i)} disabled={state.kind === "applying"}>
                      {state.kind === "applying" && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
                      Apply to slide {fix.slideIndex + 1}
                    </Button>
                  )}
                  {state.kind === "failed" && (
                    <span className="font-sans text-xs text-red-600">{state.error}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && <p className="mt-2 font-sans text-xs text-red-600">{error}</p>}
    </section>
  );
}
