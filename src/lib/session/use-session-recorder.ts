"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { classifyUtterance, matchesExecuted } from "@/lib/voice/addressed";
import { createTranscriber, type Transcriber, type TranscriberStatus } from "./transcriber";
import {
  saveSession,
  type SessionAction,
  type SessionRecord,
  type TranscriptBackend,
  type Utterance,
} from "./types";

export interface SessionRecorderInput {
  /** Recording runs only while this is true. */
  active: boolean;
  deckId: string;
  deckTitle: string;
  slideIndex: number;
  slideTitle: string;
  assetTitle: string | null;
  backend: TranscriptBackend;
  /** Deck-derived recognition hints, stable for the whole session. */
  keyterms: string[];
}

export interface SessionRecorder {
  sessionId: string | null;
  status: TranscriberStatus;
  error: string | null;
  utterances: Utterance[];
  backend: TranscriptBackend;
  /**
   * Writes the session to storage and returns its id, or null if nothing was
   * captured. `executed` is what the voice lane acted on this session, used to
   * mark instructions that the text rules alone would have missed.
   */
  finish: (actions: SessionAction[], executed?: string[], titles?: string[]) => string | null;
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Records the room for the length of a session and stamps every finished
 * sentence with the slide that was on screen when it was said. That stamping is
 * the whole point: a transcript nobody can place against the deck is just text.
 */
export function useSessionRecorder(input: SessionRecorderInput): SessionRecorder {
  const { active, deckId, deckTitle, slideIndex, slideTitle, assetTitle, backend, keyterms } = input;
  // Hints are read once at connect; a later edit must not restart the session.
  const hints = useRef<string[]>(keyterms);
  if (!active) hints.current = keyterms;

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<TranscriberStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [utterances, setUtterances] = useState<Utterance[]>([]);

  // Live stage context, read at the moment a sentence lands. Refs, not state:
  // the transcriber callback is created once and must not go stale.
  const context = useRef({ slideIndex, slideTitle, assetTitle });
  context.current = { slideIndex, slideTitle, assetTitle };

  const startedAt = useRef<number>(0);
  /** Characters spoken per diarized speaker; the busiest is taken as the presenter. */
  const spoken = useRef<Map<number, number>>(new Map());
  const presenter = useRef<number | null>(null);
  const transcriber = useRef<Transcriber | null>(null);
  const session = useRef<SessionRecord | null>(null);
  const lastText = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  /** The backend `status` belongs to: for one render after a backend switch it is still the old one's. */
  const ran = useRef(backend);

  // Slide changes bound the spans. Recording stays on across a pause, so this
  // runs on every move while a session exists, not only while listening.
  useEffect(() => {
    const record = session.current;
    if (!record) return;
    const open = record.slideSpans[record.slideSpans.length - 1];
    if (open && open.slideIndex === slideIndex) return;
    const at = Date.now() - startedAt.current;
    if (open && open.to === null) open.to = at;
    record.slideSpans.push({ slideIndex, slideTitle, from: at, to: null });
  }, [slideIndex, slideTitle]);

  useEffect(() => {
    if (!active) return;

    ran.current = backend;
    let live = true; // callbacks from a transcriber we already stopped must not touch state
    // One session per deck per visit: pausing recording or falling back to Chrome keeps the transcript.
    if (session.current?.deckId !== deckId) {
      const id = newId();
      startedAt.current = Date.now();
      spoken.current = new Map();
      presenter.current = null;
      session.current = {
        id,
        deckId,
        deckTitle,
        startedAt: new Date().toISOString(),
        endedAt: null,
        source: backend,
        utterances: [],
        actions: [],
        slideSpans: [{ slideIndex, slideTitle, from: 0, to: null }],
        notes: null,
        deckFixes: null,
      };
      setSessionId(id);
      setUtterances([]);
    } else session.current.source = backend;
    setError(null);

    const t = createTranscriber(backend, {
      onStatus: (s) => live && setStatus(s),
      onError: (m) => live && setError(m),
      onFinal: ({ text, speaker }) => {
        if (!live) return;
        // Chrome re-emits a final on restart and Deepgram can repeat a short
        // phrase across segments; the same words twice in a row are never real.
        const now = Date.now();
        if (text === lastText.current.text && now - lastText.current.at < 1500) return;
        lastText.current = { text, at: now };

        const utterance: Utterance = {
          id: newId(),
          at: now - startedAt.current,
          text,
          speaker,
          role: "unknown",
          slideIndex: context.current.slideIndex,
          slideTitle: context.current.slideTitle,
          assetTitle: context.current.assetTitle,
          // First pass, from the words alone. finish() revisits this with the
          // stronger evidence of what the voice lane actually executed.
          addressedToAgent: classifyUtterance(text).addressed,
        };

        // The presenter is whoever has spoken the most, recomputed every line.
        // First-voice-wins breaks when a host opens the meeting; this corrects
        // itself, so earlier lines are relabelled when the lead changes.
        if (speaker !== null) {
          spoken.current.set(speaker, (spoken.current.get(speaker) ?? 0) + text.length);
          let lead = presenter.current;
          let best = -1;
          spoken.current.forEach((chars, id) => {
            if (chars > best) {
              best = chars;
              lead = id;
            }
          });
          presenter.current = lead;
        }
        const roleOf = (s: number | null): Utterance["role"] =>
          s === null ? "unknown" : s === presenter.current ? "presenter" : "room";

        utterance.role = roleOf(speaker);
        const all = session.current?.utterances ?? [];
        all.push(utterance);
        for (const u of all) u.role = roleOf(u.speaker);
        setUtterances([...all]);
      },
    }, { keyterms: hints.current });
    transcriber.current = t;
    t.start().catch((e: unknown) => {
      if (!live) return;
      setError(e instanceof Error ? e.message : String(e));
      setStatus("failed");
    });

    return () => {
      t.stop();
      live = false;
      transcriber.current = null;
    };
    // deckId/deckTitle changes mid-session would mean a different deck entirely.
  }, [active, backend, deckId, deckTitle]);

  const finish = useCallback((actions: SessionAction[], executed: string[] = [], titles: string[] = []): string | null => {
    const record = session.current;
    transcriber.current?.stop();
    if (!record || record.utterances.length === 0) return null;
    record.endedAt = new Date().toISOString();
    record.actions = actions;
    const open = record.slideSpans[record.slideSpans.length - 1];
    if (open && open.to === null) open.to = Date.now() - startedAt.current;
    // Slide titles as they are now: a title fixed by voice mid-pitch shows fixed in the notes.
    for (const u of record.utterances) u.slideTitle = titles[u.slideIndex] ?? u.slideTitle;
    for (const s of record.slideSpans) s.slideTitle = titles[s.slideIndex] ?? s.slideTitle;

    // Ground truth beats pattern matching: a sentence the app acted on was
    // addressed to it, even when the wake word came through mangled.
    const ran = [...executed, ...actions.map((a) => a.utterance)].filter(Boolean);
    if (ran.length) {
      for (const u of record.utterances) {
        if (!u.addressedToAgent && matchesExecuted(u.text, ran)) u.addressedToAgent = true;
      }
    }

    saveSession(record);
    return record.id;
  }, []);

  return { sessionId, status: ran.current === backend ? status : "connecting", error, utterances, backend, finish };
}
