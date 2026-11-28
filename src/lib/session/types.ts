/** Session recording types: what the room said, tied to what was on screen. */

/** One finished sentence, stamped with the slide that was showing when it was said. */
export interface Utterance {
  id: string;
  /** ms since session start */
  at: number;
  text: string;
  /** Deepgram speaker index; null when the backend cannot tell speakers apart. */
  speaker: number | null;
  /** Guess, not ground truth: the first speaker heard is assumed to be the presenter. */
  role: "presenter" | "room" | "unknown";
  slideIndex: number;
  slideTitle: string;
  /** Asset on screen at the time, if any. */
  assetTitle: string | null;
}

/** A command the stage acted on, interleaved with speech in the timeline. */
export interface SessionAction {
  id: string;
  at: number;
  utterance: string;
  toolCall: string;
  slideIndex: number;
}

export interface SessionRecord {
  id: string;
  deckId: string;
  deckTitle: string;
  startedAt: string;
  endedAt: string | null;
  /** Which transcript backend produced the utterances. */
  source: TranscriptBackend;
  utterances: Utterance[];
  actions: SessionAction[];
  notes: SessionNotes | null;
}

export interface SlideNote {
  slideIndex: number;
  slideTitle: string;
  points: string[];
}

export interface QuestionNote {
  question: string;
  slideTitle: string;
  answered: boolean;
  answer: string | null;
}

export interface SessionNotes {
  summary: string;
  bySlide: SlideNote[];
  questions: QuestionNote[];
  objections: string[];
  commitments: string[];
  decisions: string[];
  emailDraft: { subject: string; body: string };
  generatedAt: string;
}

export type TranscriptBackend = "deepgram" | "webspeech";

export const SESSION_STORAGE_KEY = "podium.sessions.v1";

export function loadSessions(): SessionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SessionRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSession(session: SessionRecord): void {
  if (typeof window === "undefined") return;
  const all = loadSessions().filter((s) => s.id !== session.id);
  all.unshift(session);
  // Keep the store small; a pitch session is a few hundred KB of text at most.
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(all.slice(0, 20)));
}

export function loadSession(id: string): SessionRecord | null {
  return loadSessions().find((s) => s.id === id) ?? null;
}
