"use client";

// Connects Present mode to the Stage Manager voice server (voice/stage-manager), which VoiceOS runs.
// - Sends the active deck (slide titles/keywords, asset ids/names/aliases) so voice commands
//   resolve against this deck.
// - Applies each state the server sends ("next slide", "pull up the metrics", ...) through the
//   normal Podium actions, so undo, the cue log and popups behave as if clicked.
// - Reports local navigation (keys, clicks) back, so voice always starts from what's on screen.
// - Wake-word listening (on in Present; L toggles): Chrome transcribes the talk and the server acts
//   only on speech that starts with "Decklin" ("Decklin, next slide"). VoiceOS 0.1.43 never starts its own
//   wake-word listener, so this is how no-shortcut control works. VoiceOS push-to-talk still works.
// Shows nothing unless voice is offline or a command failed (one dim line, bottom-right).
import { useEffect, useRef, useState } from "react";
import { usePodium } from "@/context/podium-context";
import type { PitchSlide } from "@/lib/pitch-data";
import type { SlideEdit } from "@/app/api/voice-edit/route";

const STAGE_WS = process.env.NEXT_PUBLIC_STAGE_WS ?? "ws://127.0.0.1:4317/ws";

// The subset of the Web Speech API we use (not in TypeScript's DOM types).
type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void;
  abort: () => void;
};
type StageState = { slide: number; asset: string | null; media: "idle" | "playing" | "paused" };
type ServerMessage = { type: string; state?: StageState; cmd?: { type: string } | null; heard?: string | null; error?: string; text?: string };
type EditUndo = { deckId: string; slideId: string; before: Partial<PitchSlide> };

/** Present's room recorder (Deepgram, or Chrome speech as its fallback): when it runs, it owns the mic. */
export type RoomSpeech = { utterances: { id: string; text: string }[]; status: string; backend: string; error?: string | null };

export function VoiceBridge({ roomSpeech = null }: { roomSpeech?: RoomSpeech | null }) {
  const podium = usePodium();
  const latest = useRef(podium);
  latest.current = podium;
  const socket = useRef<WebSocket | null>(null);
  // Play/pause belongs to the server: Podium has no "paused", and its demoPlaying flag is also set
  // by clicks, which would otherwise make the server block voice while nothing is playing.
  const media = useRef<StageState["media"]>("idle");
  const [note, setNote] = useState("voice offline");
  const [ambient, setAmbient] = useState(true);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>();

  const flash = (text: string) => {
    setNote(text);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote((n) => (n === text ? "" : n)), 3000);
  };

  // Voice edits ("Decklin, change the headline to …"): the server forwards the request, Claude
  // returns the changed fields via /api/voice-edit (key stays on the Next server), and we apply
  // them with Decklin's own updateSlide. Decklin's undo covers navigation only, so keep our own.
  const edits = useRef<EditUndo[]>([]);
  const editing = useRef(false); // one edit at a time: two in flight would overwrite each other

  const editSlide = async (text: string) => {
    const p = latest.current;
    const slide = p.activeDeck.slides[p.currentSlideIndex];
    if (!slide) return;
    // Canvas slides (the slide editor) draw only their free-form elements, so a title edit wouldn't show.
    if (slide.layout === "canvas") return flash("voice edits don't work on canvas slides yet");
    if (editing.current) return flash("still editing…");
    editing.current = true;
    clearTimeout(noteTimer.current);
    setNote("editing…"); // stays until the result replaces it
    try {
      const res = await fetch("/api/voice-edit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          instruction: text,
          deckTitle: p.activeDeck.title,
          slide: {
            title: slide.title,
            subtitle: slide.subtitle,
            bullets: slide.bullets,
            stats: slide.stats?.map(({ label, value, delta }) => ({ label, value, ...(delta ? { delta } : {}) })),
          },
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { edit?: SlideEdit; error?: string };
      if (!res.ok || !body.edit) return flash(body.error ?? "edit failed");
      const e = body.edit;
      if (!e.understood) return flash(`didn't catch “${text.slice(0, 40)}”`);
      const patch: Partial<PitchSlide> = {};
      if (e.title) patch.title = e.title; // never blank the headline
      if (e.subtitle !== null) patch.subtitle = e.subtitle;
      if (e.bullets !== null) patch.bullets = e.bullets;
      if (e.stats !== null) patch.stats = e.stats.map(({ label, value, delta }) => ({ label, value, ...(delta ? { delta } : {}) }));
      const keys = Object.keys(patch) as (keyof PitchSlide)[];
      if (!keys.length) return flash("nothing to change");
      // Applied to the slide that was on screen when the request was made, even if it moved since.
      const before = Object.fromEntries(keys.map((k) => [k, slide[k]])) as Partial<PitchSlide>;
      edits.current = [...edits.current.slice(-19), { deckId: p.activeDeck.id, slideId: slide.id, before }];
      latest.current.updateSlide(p.activeDeck.id, slide.id, patch);
      flash(e.summary || "edited");
      send({ type: "edited", undoable: edits.current.length });
    } catch {
      flash("edit failed");
    } finally {
      editing.current = false;
    }
  };

  const undoEdit = () => {
    const last = edits.current.pop();
    if (last) {
      latest.current.updateSlide(last.deckId, last.slideId, last.before);
      flash("edit undone");
    }
    send({ type: "edited", undoable: edits.current.length });
  };

  const send = (msg: unknown) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(msg));
  };

  const sendHello = () => {
    const d = latest.current.activeDeck;
    send({
      type: "hello",
      deck: {
        slides: d.slides.map((s) => ({ title: s.title, keywords: [s.section, ...s.topicKeywords] })),
        assets: d.assets.map((a) => ({ id: a.id, name: a.title, kind: a.kind, aliases: [a.key, ...a.voiceAliases] })),
      },
    });
  };

  const sendSync = () => {
    const p = latest.current;
    if (!p.activeAssetId) media.current = "idle";
    send({ type: "sync", state: { slide: p.currentSlideIndex, asset: p.activeAssetId, media: media.current } });
  };

  // Make the screen match the server's state, using Podium's own actions.
  const apply = (target: StageState, label: string) => {
    const p = latest.current;
    // An id this deck doesn't have (another tab sent a different deck): never let Podium guess.
    if (target.asset && !p.activeDeck.assets.some((a) => a.id === target.asset)) return;
    media.current = target.media;
    const slideChanged = target.slide !== p.currentSlideIndex;
    if (slideChanged) p.goToSlide(target.slide, label); // also closes any open asset
    if (target.asset && (slideChanged || target.asset !== p.activeAssetId)) p.openAsset(target.asset, label);
    else if (!target.asset && p.activeAssetId && !slideChanged) p.closeAsset(label);
    p.setDemoPlaying(target.media === "playing");
  };

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      const ws = new WebSocket(STAGE_WS);
      socket.current = ws;
      // On (re)connect the page is the authority: send our deck and where we are.
      ws.onopen = () => { setNote(""); sendHello(); sendSync(); send({ type: "edited", undoable: edits.current.length }); };
      // Ignore a superseded socket closing late (React StrictMode mounts twice in dev).
      ws.onclose = () => { if (socket.current !== ws) return; setNote("voice offline"); if (!stopped) retry = setTimeout(connect, 1500); };
      ws.onmessage = (e) => {
        const m: ServerMessage = JSON.parse(String(e.data));
        if (m.type === "error" && m.error) return flash(m.error);
        if (m.type === "edit_request" && m.text) return void editSlide(m.text);
        if (m.type === "undo_edit") return undoEdit();
        // Only act on real commands; the "connect" snapshot would undo our own sync.
        if (m.type === "state" && m.state && m.cmd) apply(m.state, m.heard ?? `VoiceOS: ${m.cmd.type}`);
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); socket.current?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Undo" means the edit just made on this slide: moving to another slide or deck drops the stack,
  // so a later "undo" can't revert an edit on a slide that isn't on screen.
  useEffect(() => {
    if (edits.current.length) { edits.current = []; send({ type: "edited", undoable: 0 }); }
  }, [podium.currentSlideIndex, podium.activeDeck.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // New or edited deck -> resend it. Local navigation -> report it (a no-op on the server when it
  // already matches, e.g. right after we applied a voice command).
  useEffect(sendHello, [podium.activeDeck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(sendSync, [podium.currentSlideIndex, podium.activeAssetId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chrome runs one speech recognition session per browser, so two recognizers knock each other out.
  // While Present's room recorder runs, the wake lane reads its finished sentences instead of
  // listening itself; our own recognizer only runs where there's no recorder (Practice, recording
  // off) or the recorder's Chrome fallback has died.
  const useRoom = roomSpeech !== null && !(roomSpeech.status === "failed" && roomSpeech.backend === "webspeech");
  const forwarded = useRef(new Set<string>());
  useEffect(() => {
    if (!roomSpeech) return;
    for (const u of roomSpeech.utterances) {
      if (forwarded.current.has(u.id)) continue;
      forwarded.current.add(u.id); // even when not sent, so nothing is replayed later
      if (useRoom && ambient && podium.micListening) send({ type: "heard", text: u.text });
    }
  }, [roomSpeech?.utterances]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!useRoom || !roomSpeech?.error || roomSpeech.backend !== "webspeech") return;
    send({ type: "listen", event: "room_error", detail: roomSpeech.error });
    flash(/network/.test(roomSpeech.error) ? "wake word needs internet" : roomSpeech.error.slice(0, 60));
  }, [roomSpeech?.error]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!roomSpeech) return;
    send({ type: "listen", event: `room_${roomSpeech.status}`, detail: roomSpeech.backend });
    if (roomSpeech.status === "listening" && ambient) flash("listening for “Decklin”");
  }, [roomSpeech?.status, roomSpeech?.backend]); // eslint-disable-line react-hooks/exhaustive-deps

  // Wake-word listening of our own (while the page's mic is armed; L toggles): Chrome's speech
  // recognition sends each finished phrase to the server, which ignores anything not addressed to
  // "Decklin". Chrome sends this audio to Google for recognition.
  useEffect(() => {
    if (!ambient || !podium.micListening || useRoom) return;
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) { flash("wake word needs Chrome"); setAmbient(false); return; }
    let active = true;
    let fails = 0; // consecutive sessions that ended in an error: back off restarts
    // Report what Chrome's recognizer does to the voice server log (the only way to see it remotely).
    const report = (event: string, detail = "") => send({ type: "listen", event, detail });
    // start() throws if Chrome hasn't released the previous session yet (the mic is re-armed quickly
    // when decks load): retry instead of silently never listening.
    const begin = (attempt = 0) => {
      if (!active) return;
      try { rec.start(); } catch (err) {
        report("start_failed", String(err).slice(0, 80));
        if (attempt < 10) setTimeout(() => begin(attempt + 1), 300);
      }
    };
    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onstart = () => report("started");
    rec.onresult = (e) => {
      fails = 0;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) send({ type: "heard", text: e.results[i][0].transcript });
      }
    };
    rec.onerror = (e) => {
      if (e.error !== "no-speech" && e.error !== "aborted") report("error", e.error);
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { active = false; setAmbient(false); flash("microphone blocked"); }
      else if (e.error === "network") { fails++; flash("wake word needs internet"); }
      else if (e.error === "audio-capture") { fails++; flash("no microphone"); }
    };
    // Chrome ends sessions after silence or about a minute: restart while still on.
    // Normal end of a session: restart at once. Timers are throttled in hidden pages (e.g. behind
    // Excel), so only the error backoff uses one.
    rec.onend = () => {
      if (!active) return;
      if (fails === 0) return begin();
      setTimeout(() => begin(), Math.min(250 * 2 ** fails, 8000));
    };
    begin();
    flash("listening for “Decklin”");
    return () => { active = false; rec.abort(); };
  }, [ambient, podium.micListening, useRoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tell the server when Present is hidden (another app in front) or visible again, so "back to the
  // slides" state stays right if the presenter returns by hand, and the log shows what happened.
  useEffect(() => {
    const report = () => send({ type: "visibility", hidden: document.hidden });
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // L toggles wake-word listening.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "l") setAmbient((on) => { if (on) flash("not listening for “Decklin”"); return !on; });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return note ? (
    <div className="pointer-events-none fixed bottom-1 right-2 z-50 font-mono text-[10px] opacity-60" aria-live="polite">
      {note}
    </div>
  ) : null;
}
