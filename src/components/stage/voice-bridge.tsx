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
import { classifyUtterance } from "@/lib/voice/addressed";
import type { useLiveEdits } from "@/lib/live-edit/use-live-edits";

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

/** Present's room recorder (Deepgram, or Chrome speech as its fallback): when it runs, it owns the mic. */
export type RoomSpeech = { utterances: { id: string; text: string }[]; status: string; backend: string; error?: string | null };

/**
 * `edits`: the live-edit engine (Present). Leave it out to turn voice editing off: edit requests
 * are then ignored with a short note, while navigation, assets and app switching still work.
 */
export function VoiceBridge({ edits = null, roomSpeech = null }: { edits?: ReturnType<typeof useLiveEdits> | null; roomSpeech?: RoomSpeech | null }) {
  const podium = usePodium();
  const latest = useRef(podium);
  latest.current = podium;
  const socket = useRef<WebSocket | null>(null);
  // Play/pause belongs to the server: Podium has no "paused", and its demoPlaying flag is also set
  // by clicks, which would otherwise make the server block voice while nothing is playing.
  const media = useRef<StageState["media"]>("idle");
  // Empty at mount: a bridge that has not connected yet is not a failure, and a
  // permanent "voice offline" on stage reads as a broken product. Real drops flash.
  const [note, setNote] = useState("");
  const [ambient, setAmbient] = useState(true);
  const noteTimer = useRef<ReturnType<typeof setTimeout>>();

  // "Hey Siri"-style cue: a soft blue glow around the screen from the moment "Decklin" is heard
  // until the request is handled (slide moved, edit landed, or "didn't catch"). Each step sets a
  // ceiling so it can never get stuck on.
  const [glow, setGlow] = useState(false);
  const glowTimer = useRef<ReturnType<typeof setTimeout>>();
  const startGlow = (maxMs: number) => {
    setGlow(true);
    clearTimeout(glowTimer.current);
    glowTimer.current = setTimeout(() => setGlow(false), maxMs);
  };
  const endGlow = (afterMs = 250) => {
    clearTimeout(glowTimer.current);
    glowTimer.current = setTimeout(() => setGlow(false), afterMs);
  };
  /** Send a finished phrase to the server; glow if it was addressed to Decklin. */
  const sendHeard = (text: string) => {
    // Only speech addressed to Decklin glows; "with Decklin you never touch the keyboard" doesn't.
    const c = classifyUtterance(text);
    if (c.addressed) startGlow(c.kind === "wake-only" ? 4000 : 2500);
    send({ type: "heard", text });
  };

  const flash = (text: string) => {
    setNote(text);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote((n) => (n === text ? "" : n)), 3000);
  };

  // Voice edits ("Decklin, make the title bold"): the server decides what is an edit and forwards
  // it; Andy's live-edit engine (useLiveEdits -> /api/edit-slide) makes the change, keeps the undo/
  // redo history and the Live edits sidebar. One engine for typed and spoken edits.
  const editsRef = useRef(edits);
  editsRef.current = edits;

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
      ws.onopen = () => { setNote(""); sendHello(); sendSync(); send({ type: "edited", undoable: editsRef.current?.undoable ?? 0 }); };
      // Ignore a superseded socket closing late (React StrictMode mounts twice in dev).
      ws.onclose = () => { if (socket.current !== ws) return; flash("voice offline"); if (!stopped) retry = setTimeout(connect, 1500); };
      ws.onmessage = (e) => {
        const m: ServerMessage = JSON.parse(String(e.data));
        if (m.type === "error" && m.error) { endGlow(); return flash(m.error); }
        const ed = editsRef.current;
        if (m.type === "edit_request" && m.text) {
          if (!ed) { endGlow(); return flash("slide edits are off while presenting"); }
          startGlow(20000); // held until the edit finishes (see the edits effect below)
          return ed.run(m.text, "voice");
        }
        if (m.type === "undo_edit") { endGlow(400); return void flash(ed?.undoLast() ? "edit undone" : "nothing to undo"); }
        if (m.type === "redo_edit") { endGlow(400); return void flash(ed?.redoLast() ? "edit redone" : "nothing to redo"); }
        // Only act on real commands; the "connect" snapshot would undo our own sync.
        if (m.type === "state" && m.state && m.cmd) {
          endGlow(300);
          apply(m.state, m.heard ?? `VoiceOS: ${m.cmd.type}`);
        }
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); socket.current?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tell the server how many edits "Decklin, undo" can take back (edits made on this slide since
  // arriving on it); otherwise "undo" means navigation.
  // With editing off this stays 0, so "Decklin, undo" is always navigation undo.
  useEffect(() => send({ type: "edited", undoable: edits?.undoable ?? 0 }), [edits?.undoable]); // eslint-disable-line react-hooks/exhaustive-deps

  // The one-line note follows the newest edit: "editing…" while it runs, then its summary or error.
  const head = edits?.entries[0];
  useEffect(() => {
    if (!head || head.source !== "voice") return;
    if (head.status === "working") { clearTimeout(noteTimer.current); setNote("editing…"); }
    else if (head.status === "applied" || head.status === "no-change" || head.status === "failed") {
      endGlow(300);
      flash(head.error ?? head.summary ?? "edited");
    }
  }, [head?.id, head?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // New or edited deck -> resend it. Local navigation -> report it (a no-op on the server when it
  // already matches, e.g. right after we applied a voice command).
  useEffect(sendHello, [podium.activeDeck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(sendSync, [podium.currentSlideIndex, podium.activeAssetId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chrome runs one speech recognition session per browser, so two recognizers knock each other out.
  // While Present's room recorder runs, the wake lane reads its finished sentences instead of
  // listening itself; our own recognizer only runs where there's no recorder (recording
  // off) or the recorder's Chrome fallback has died.
  const useRoom = roomSpeech !== null && !(roomSpeech.status === "failed" && roomSpeech.backend === "webspeech");
  const forwarded = useRef(new Set<string>());
  useEffect(() => {
    if (!roomSpeech) return;
    for (const u of roomSpeech.utterances) {
      if (forwarded.current.has(u.id)) continue;
      forwarded.current.add(u.id); // even when not sent, so nothing is replayed later
      if (useRoom && ambient && podium.micListening) sendHeard(u.text);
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
        if (!e.results[i].isFinal) continue;
        const text = e.results[i][0].transcript;
        sendHeard(text);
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

  return (
    <>
      <div
        aria-hidden
        data-decklin-glow={glow ? "on" : "off"}
        className={`pointer-events-none fixed inset-0 z-[60] transition-opacity ${
          glow ? "opacity-100 duration-150 motion-safe:animate-[decklin-glow_1.4s_ease-in-out_infinite]" : "opacity-0 duration-300"
        }`}
        // Edge gradients, not box-shadow: globals.css turns every shadow off.
        style={{
          background: [
            "linear-gradient(to right, rgba(0, 71, 255, 0.42), rgba(90, 150, 255, 0.12) 2.5%, transparent 7%)",
            "linear-gradient(to left, rgba(0, 71, 255, 0.42), rgba(90, 150, 255, 0.12) 2.5%, transparent 7%)",
            "linear-gradient(to bottom, rgba(0, 71, 255, 0.42), rgba(90, 150, 255, 0.12) 4%, transparent 11%)",
            "linear-gradient(to top, rgba(0, 71, 255, 0.42), rgba(90, 150, 255, 0.12) 4%, transparent 11%)",
          ].join(", "),
          border: "2px solid rgba(0, 71, 255, 0.55)",
        }}
      />
      {note && (
        <div className="pointer-events-none fixed bottom-1 right-2 z-50 font-mono text-[10px] opacity-60" aria-live="polite">
          {note}
        </div>
      )}
    </>
  );
}
