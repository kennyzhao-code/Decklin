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

type StageState = { slide: number; asset: string | null; media: "idle" | "playing" | "paused" };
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

  return null;
}
