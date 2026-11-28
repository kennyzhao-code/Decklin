"use client";

// Connects Present mode to the Stage Manager voice server (voice/stage-manager), which VoiceOS runs.
// - Sends the active deck (slide titles/keywords, asset ids/names/aliases) so voice commands
//   resolve against this deck.
// - Applies each state the server sends ("next slide", "pull up the metrics", ...) through the
//   normal Podium actions, so undo, the cue log and popups behave as if clicked.
// - Reports local navigation (keys, clicks) back, so voice always starts from what's on screen.
// Renders nothing. If the voice server isn't running it just keeps retrying quietly.
import { useEffect, useRef } from "react";
import { usePodium } from "@/context/podium-context";

const STAGE_WS = process.env.NEXT_PUBLIC_STAGE_WS ?? "ws://127.0.0.1:4317/ws";

// The subset of the Web Speech API we use (not in TypeScript's DOM types).
type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};
type StageState ={ slide: number; asset: string | null; media: "idle" | "playing" | "paused" };
type ServerMessage = { type: string; state?: StageState; cmd?: { type: string } | null; heard?: string | null };

export function VoiceBridge() {
  const podium = usePodium();
  const latest = useRef(podium);
  latest.current = podium;
  const socket = useRef<WebSocket | null>(null);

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
    send({ type: "sync", state: { slide: p.currentSlideIndex, asset: p.activeAssetId, media: p.demoPlaying ? "playing" : "idle" } });
  };

  // Make the screen match the server's state, using Podium's own actions.
  const apply = (target: StageState, label: string) => {
    const p = latest.current;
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
      ws.onopen = () => { sendHello(); sendSync(); };
      ws.onclose = () => { if (!stopped) retry = setTimeout(connect, 1500); };
      ws.onmessage = (e) => {
        const m: ServerMessage = JSON.parse(String(e.data));
        // Only act on real commands; the "connect" snapshot would undo our own sync.
        if (m.type === "state" && m.state && m.cmd) apply(m.state, m.heard ?? `VoiceOS: ${m.cmd.type}`);
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); socket.current?.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New or edited deck -> resend it. Local navigation -> report it (a no-op on the server when it
  // already matches, e.g. right after we applied a voice command).
  useEffect(sendHello, [podium.activeDeck]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(sendSync, [podium.currentSlideIndex, podium.activeAssetId, podium.demoPlaying]); // eslint-disable-line react-hooks/exhaustive-deps

  // Always-on listening: while the mic is armed (Present mode arms it; L toggles it), Chrome's
  // speech recognition hears the talk and sends each finished phrase to the server, which acts only
  // on explicit commands ("…next slide", "pull up the metrics"). No shortcut or wake word needed.
  // Note: Chrome sends this audio to Google for recognition.
  useEffect(() => {
    if (!podium.micListening) return;
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) return; // not Chrome: push-to-talk through VoiceOS still works
    let active = true;
    const rec = new Recognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-US";
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) send({ type: "heard", text: e.results[i][0].transcript });
      }
    };
    rec.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") active = false; };
    // Chrome ends sessions after silence or about a minute: restart while still armed.
    rec.onend = () => { if (active) setTimeout(() => { if (active) try { rec.start(); } catch {} }, 250); };
    try { rec.start(); } catch {}
    return () => { active = false; rec.abort(); };
  }, [podium.micListening]);

  // L mutes/unmutes always-on listening.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "l") latest.current.setMicListening(!latest.current.micListening);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
