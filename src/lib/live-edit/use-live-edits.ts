"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePodium } from "@/context/podium-context";
import type { PitchSlide } from "@/lib/pitch-data";
import { applyOps, slideForModel } from "./apply";
import { elementsFromSlide } from "@/lib/canvas";
import { normalizeOp, type SlideEdit } from "./schema";
import { parseHeard } from "./voice";

export type LiveEditStatus = "working" | "applied" | "no-change" | "failed" | "undone";

export interface LiveEditEntry {
  id: string;
  at: string;
  source: "voice" | "typed";
  instruction: string;
  deckId: string;
  slideId: string;
  slideNumber: number;
  status: LiveEditStatus;
  summary?: string;
  error?: string;
  /** The slide before this edit, for undo. */
  before?: PitchSlide;
  /** The slide right after this edit, for redo. */
  after?: PitchSlide;
  /** False once a newer edit lands on the same slide after this one was undone. */
  redoable?: boolean;
  ms?: number;
}

/** Event VoiceBridge fires with each finished phrase Chrome transcribes. */
export const HEARD_EVENT = "decklin:heard";

/** A patch that puts a slide back exactly as `before`, clearing fields an edit added since. */
const restorePatch = (before: PitchSlide, current: PitchSlide | undefined): Partial<PitchSlide> => {
  const keys = new Set([...Object.keys(before), ...Object.keys(current ?? {})]);
  ["id", "index", "code"].forEach((k) => keys.delete(k));
  return Object.fromEntries(Array.from(keys).map((k) => [k, before[k as keyof PitchSlide]])) as Partial<PitchSlide>;
};

/**
 * Live slide editing for Practice mode: "Decklin, <edit>" (or typed text) goes to
 * /api/edit-slide, the returned ops are applied to the slide that was on screen, and each
 * request becomes an entry in a feed with undo and redo.
 */
export function useLiveEdits() {
  const podium = usePodium();
  const latest = useRef(podium);
  latest.current = podium;
  const [entries, setEntries] = useState<LiveEditEntry[]>([]);
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const armedUntil = useRef(0);
  const [lastAppliedAt, setLastAppliedAt] = useState(0);

  const patchEntry = (id: string, patch: Partial<LiveEditEntry>) =>
    setEntries((list) => list.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const run = useCallback((instruction: string, source: LiveEditEntry["source"]) => {
    const p = latest.current;
    const slide = p.activeDeck.slides[p.currentSlideIndex];
    if (!slide || !instruction.trim()) return;
    const entry: LiveEditEntry = {
      id: `edit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toTimeString().slice(0, 8),
      source,
      instruction: instruction.trim(),
      deckId: p.activeDeck.id,
      slideId: slide.id,
      slideNumber: p.currentSlideIndex + 1,
      status: "working",
    };
    setEntries((list) => [entry, ...list].slice(0, 50));

    // One edit at a time, each against the slide as it is after the previous one.
    queue.current = queue.current.then(async () => {
      const t0 = performance.now();
      const findSlide = () =>
        latest.current.decks.find((d) => d.id === entry.deckId)?.slides.find((s) => s.id === entry.slideId);
      const current = findSlide();
      if (!current) return patchEntry(entry.id, { status: "failed", error: "Slide no longer exists." });
      const ask = async (slide: PitchSlide): Promise<SlideEdit> => {
        const res = await fetch("/api/edit-slide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instruction: entry.instruction,
            slide: slideForModel(slide),
            deckTitles: latest.current.activeDeck.slides.map((s) => s.title),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.edit) throw new Error(body.error ?? `HTTP ${res.status}`);
        return body.edit as SlideEdit;
      };
      try {
        let edit = await ask(current);
        let before = findSlide(); // re-read: the presenter may have edited meanwhile
        if (!before) throw new Error("Slide no longer exists.");
        const original = before;
        let converted = false;
        // Styling a structured slide: turn it into a freeform slide, then ask again.
        if (edit.needsCanvas && before.layout !== "canvas") {
          before = { ...before, layout: "canvas", elements: elementsFromSlide(before) };
          converted = true;
          edit = await ask(before);
        }
        const result = applyOps(before, edit.understood ? edit.ops.map(normalizeOp) : []);
        const { applied } = result;
        const patch: Partial<PitchSlide> = converted
          ? { layout: "canvas", elements: before.elements, ...result.patch }
          : result.patch;
        before = original;
        const ms = Math.round(performance.now() - t0);
        if (applied === 0) {
          return patchEntry(entry.id, { status: "no-change", summary: edit.summary || "Nothing to change.", ms });
        }
        latest.current.updateSlide(entry.deckId, entry.slideId, patch);
        setLastAppliedAt(Date.now());
        const summary = converted ? `Made the slide freeform, then: ${edit.summary}` : edit.summary;
        const after = { ...before, ...patch } as PitchSlide;
        // A new edit on this slide ends the redo chain of edits undone before it, as in any editor.
        setEntries((list) =>
          list.map((x) =>
            x.id === entry.id
              ? { ...x, status: "applied", summary, before, after, ms }
              : x.slideId === entry.slideId && x.status === "undone"
              ? { ...x, redoable: false }
              : x
          )
        );
      } catch (e) {
        patchEntry(entry.id, { status: "failed", error: e instanceof Error ? e.message : "Edit failed." });
      }
    });
  }, []);

  /** Undo an applied edit. Only the most recent applied edit on its slide can be undone. */
  const undo = useCallback((id: string) => {
    const entry = entriesRef.current.find((e) => e.id === id);
    if (!entry?.before || !canUndo(entriesRef.current, entry)) return;
    const current = latest.current.decks
      .find((d) => d.id === entry.deckId)
      ?.slides.find((s) => s.id === entry.slideId);
    latest.current.updateSlide(entry.deckId, entry.slideId, restorePatch(entry.before, current));
    setLastAppliedAt(Date.now());
    patchEntry(id, { status: "undone", redoable: true });
  }, []);

  /** Re-apply an undone edit. Only the next edit in that slide's undo chain can be redone. */
  const redo = useCallback((id: string) => {
    const entry = entriesRef.current.find((e) => e.id === id);
    if (!entry?.after || !canRedo(entriesRef.current, entry)) return;
    const current = latest.current.decks
      .find((d) => d.id === entry.deckId)
      ?.slides.find((s) => s.id === entry.slideId);
    latest.current.updateSlide(entry.deckId, entry.slideId, restorePatch(entry.after, current));
    setLastAppliedAt(Date.now());
    patchEntry(id, { status: "applied" });
  }, []);

  // Voice: VoiceBridge forwards each transcript; act on "Decklin, <edit>".
  useEffect(() => {
    const onHeard = (e: Event) => {
      const text = String((e as CustomEvent<string>).detail ?? "");
      const intent = parseHeard(text, Date.now() < armedUntil.current);
      armedUntil.current = 0;
      if (!intent) return;
      if (intent.kind === "armed") {
        armedUntil.current = Date.now() + 4000;
      } else if (intent.kind === "undo-edit") {
        const last = entriesRef.current.find((x) => x.status === "applied");
        if (last) undo(last.id);
      } else if (intent.kind === "redo-edit") {
        // The slide most recently undone on, then that slide's next redo.
        const recent = entriesRef.current.find((x) => x.status === "undone" && x.redoable);
        const target = recent && entriesRef.current.find((x) => x.slideId === recent.slideId && canRedo(entriesRef.current, x));
        if (target) redo(target.id);
      } else {
        run(intent.command, "voice");
      }
    };
    window.addEventListener(HEARD_EVENT, onHeard);
    return () => window.removeEventListener(HEARD_EVENT, onHeard);
  }, [run, undo, redo]);

  return {
    entries,
    run,
    undo,
    redo,
    lastAppliedAt,
    canUndo: (e: LiveEditEntry) => canUndo(entries, e),
    canRedo: (e: LiveEditEntry) => canRedo(entries, e),
  };
}

function canUndo(entries: LiveEditEntry[], entry: LiveEditEntry) {
  if (entry.status !== "applied" || !entry.before) return false;
  // Entries are newest first: the first applied one for this slide is the only undoable one.
  return entries.find((e) => e.slideId === entry.slideId && e.status === "applied")?.id === entry.id;
}

function canRedo(entries: LiveEditEntry[], entry: LiveEditEntry) {
  if (entry.status !== "undone" || !entry.after || !entry.redoable) return false;
  // Newest first: the undone entries above this slide's newest applied edit form its redo
  // chain, and the one closest to that applied edit (the oldest undone) is redone first.
  const slide = entries.filter((e) => e.slideId === entry.slideId && (e.status === "applied" || e.status === "undone"));
  const firstApplied = slide.findIndex((e) => e.status === "applied");
  const chain = (firstApplied === -1 ? slide : slide.slice(0, firstApplied)).filter((e) => e.status === "undone" && e.redoable);
  return chain[chain.length - 1]?.id === entry.id;
}
