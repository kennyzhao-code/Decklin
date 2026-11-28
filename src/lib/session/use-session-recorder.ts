"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
}

export interface SessionRecorder {
  sessionId: string | null;
  status: TranscriberStatus;
  error: string | null;
  utterances: Utterance[];
  backend: TranscriptBackend;
  /** Writes the session to storage and returns its id, or null if nothing was captured. */
  finish: (actions: SessionAction[]) => string | null;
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
  const { active, deckId, deckTitle, slideIndex, slideTitle, assetTitle, backend } = input;

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<TranscriberStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [utterances, setUtterances] = useState<Utterance[]>([]);

  // Live stage context, read at the moment a sentence lands. Refs, not state:
  // the transcriber callback is created once and must not go stale.
  const context = useRef({ slideIndex, slideTitle, assetTitle });
  context.current = { slideIndex, slideTitle, assetTitle };

  const startedAt = useRef<number>(0);
  const firstSpeaker = useRef<number | null>(null);
  const transcriber = useRef<Transcriber | null>(null);
  const session = useRef<SessionRecord | null>(null);
  const lastText = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  useEffect(() => {
    if (!active) return;

    const id = newId();
    startedAt.current = Date.now();
    firstSpeaker.current = null;
    session.current = {
      id,
      deckId,
      deckTitle,
      startedAt: new Date().toISOString(),
      endedAt: null,
      source: backend,
      utterances: [],
      actions: [],
      notes: null,
    };
    setSessionId(id);
    setUtterances([]);
    setError(null);

    const t = createTranscriber(backend, {
      onStatus: setStatus,
      onError: setError,
      onFinal: ({ text, speaker }) => {
        // Chrome re-emits a final on restart and Deepgram can repeat a short
        // phrase across segments; the same words twice in a row are never real.
        const now = Date.now();
        if (text === lastText.current.text && now - lastText.current.at < 4000) return;
        lastText.current = { text, at: now };

        // Speaker numbers are arbitrary; whoever talks first is taken to be the
        // presenter. A guess, surfaced as one in the UI.
        if (speaker !== null && firstSpeaker.current === null) firstSpeaker.current = speaker;
        const role: Utterance["role"] =
          speaker === null ? "unknown" : speaker === firstSpeaker.current ? "presenter" : "room";

        const utterance: Utterance = {
          id: newId(),
          at: Date.now() - startedAt.current,
          text,
          speaker,
          role,
          slideIndex: context.current.slideIndex,
          slideTitle: context.current.slideTitle,
          assetTitle: context.current.assetTitle,
        };
        session.current?.utterances.push(utterance);
        setUtterances((prev) => [...prev, utterance]);
      },
    });
    transcriber.current = t;
    t.start().catch((e: unknown) => {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("failed");
    });

    return () => {
      t.stop();
      transcriber.current = null;
    };
    // deckId/deckTitle changes mid-session would mean a different deck entirely.
  }, [active, backend, deckId, deckTitle]);

  const finish = useCallback((actions: SessionAction[]): string | null => {
    const record = session.current;
    transcriber.current?.stop();
    if (!record || record.utterances.length === 0) return null;
    record.endedAt = new Date().toISOString();
    record.actions = actions;
    saveSession(record);
    return record.id;
  }, []);

  return { sessionId, status, error, utterances, backend, finish };
}
