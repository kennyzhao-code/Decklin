"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Box,
  ChevronLeft,
  ChevronRight,
  Code2,
  Grid,
  Mic,
  MicOff,
  Radio,
  StickyNote,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { TranscriptPanel } from "@/components/stage/transcript-panel";
import { usePodium } from "@/context/podium-context";
import { useSessionRecorder } from "@/lib/session/use-session-recorder";
import type { SessionAction, TranscriptBackend } from "@/lib/session/types";

const SpatialStageRig = dynamic(
  () =>
    import("@/components/three/spatial-stage-rig").then(
      (m) => m.SpatialStageRig
    ),
  { ssr: false }
);

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

interface PresentSurfaceProps {
  deckId?: string;
}

export function PresentSurface({ deckId }: PresentSurfaceProps) {
  const router = useRouter();
  const {
    decks,
    activeDeck,
    setActiveDeckId,
    currentSlideIndex,
    activeAssetId,
    popupWindowOpen,
    micListening,
    setMicListening,
    nextSlide,
    prevSlide,
    goToSlide,
    openAsset,
    closeAsset,
    playDemo,
    undoLastAction,
    canUndo,
    getStateSnapshot,
    interpretNaturalUtterance,
    lastCue,
    transcriptLog,
    bumpRouteTransition,
  } = usePodium();

  const [darkStage, setDarkStage] = useState(true);
  const [viewMode, setViewMode] = useState<"slide" | "grid" | "3d">("slide");
  const [showNotes, setShowNotes] = useState(false);
  const [showMcpConsole, setShowMcpConsole] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [utteranceInput, setUtteranceInput] = useState("");
  const [recordRoom, setRecordRoom] = useState(true);
  // Debug surface, not a stage surface: recording runs regardless, the panel is opt-in.
  const [showTranscript, setShowTranscript] = useState(false);
  const [backend, setBackend] = useState<TranscriptBackend>("deepgram");

  const slideForStamp = activeDeck.slides[currentSlideIndex] ?? activeDeck.slides[0];

  // Recognition hints. Proper nouns and product terms earn their slot; common
  // words waste it, so single short words are dropped.
  const keyterms = useMemo(() => {
    const terms = [
      activeDeck.title,
      ...activeDeck.slides.flatMap((s) => [s.title, ...s.topicKeywords]),
      ...activeDeck.assets.flatMap((a) => [a.title, a.key, ...a.voiceAliases]),
    ];
    const seen = new Set<string>();
    return terms
      .map((t) => t.trim())
      .filter((t) => {
        const key = t.toLowerCase();
        if (t.length < 4 || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 100);
  }, [activeDeck]);

  const recorder = useSessionRecorder({
    active: recordRoom && micListening,
    deckId: activeDeck.id,
    deckTitle: activeDeck.title,
    slideIndex: currentSlideIndex,
    slideTitle: slideForStamp?.title ?? "Untitled slide",
    assetTitle: activeDeck.assets.find((a) => a.id === activeAssetId)?.title ?? null,
    backend,
    keyterms,
  });

  // Deepgram needs a key and a reachable network; Chrome's recognition needs
  // neither. Fall back rather than lose the record of the room.
  useEffect(() => {
    if (recorder.status === "failed" && backend === "deepgram") setBackend("webspeech");
  }, [recorder.status, backend]);

  // Sync route deckId and arm session microphone strictly while Present Mode is mounted
  useEffect(() => {
    if (deckId && decks.some((d) => d.id === deckId)) {
      setActiveDeckId(deckId);
    }
    setMicListening(true);
    return () => {
      setMicListening(false);
    };
  }, [deckId, decks, setActiveDeckId, setMicListening]);

  useEffect(() => {
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const endSession = () => {
    closeAsset("Session ended");
    setMicListening(false);
    const actions: SessionAction[] = transcriptLog.map((cue) => ({
      id: cue.id,
      at: Date.parse(cue.timestamp) || 0,
      utterance: cue.utterance,
      toolCall: cue.toolCall,
      slideIndex: currentSlideIndex,
    }));
    const savedId = recorder.finish(actions);
    if (savedId) {
      bumpRouteTransition(`NOTES // ${activeDeck.title}`);
      router.push(`/notes/${savedId}`);
      return;
    }
    bumpRouteTransition(`STUDIO // ${activeDeck.title}`);
    router.push(`/studio/${activeDeck.id}`);
  };

  // Keyboard shortcuts for presenter / stage debugging
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        nextSlide();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevSlide();
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (activeAssetId) {
          closeAsset();
        } else if (viewMode !== "slide") {
          setViewMode("slide");
        } else {
          endSession();
        }
      } else if (e.key.toLowerCase() === "z" && canUndo) {
        e.preventDefault();
        undoLastAction();
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        setShowNotes((v) => !v);
      } else if (e.key.toLowerCase() === "g") {
        e.preventDefault();
        setViewMode((m) => (m === "grid" ? "slide" : "grid"));
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAssetId, canUndo, closeAsset, nextSlide, prevSlide, undoLastAction, viewMode]);

  const activeSlide =
    activeDeck.slides[currentSlideIndex] ?? activeDeck.slides[0];
  const activeAsset = activeDeck.assets.find((a) => a.id === activeAssetId);
  const slideLinkedAsset = activeDeck.assets.find(
    (a) => a.id === activeSlide?.linkedAssetId
  );

  const handleUtteranceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!utteranceInput.trim()) return;
    interpretNaturalUtterance(utteranceInput);
    setUtteranceInput("");
  };

  const shell = darkStage ? "bg-[#0A0A0A] text-white" : "bg-white text-ink";
  const border = darkStage ? "border-[#262626]" : "border-ink";

  return (
    <div className={`flex min-h-screen w-full flex-col ${shell}`}>
      {/* TOP STAGE BAR */}
      <header
        className={`flex h-14 shrink-0 items-center justify-between border-b ${border} px-6`}
      >
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 bg-cobalt px-3 py-1 font-mono text-xs font-bold uppercase tracking-wider text-white">
            <Mic className="h-3.5 w-3.5" />
            <span>{micListening ? "MIC ARMED · LISTENING" : "STANDBY"}</span>
          </div>

          <span className="font-display text-sm font-bold tracking-tight">
            {activeDeck.title}
          </span>

          <span className="border border-current px-2 py-0.5 font-mono text-xs">
            {formatClock(elapsed)}
          </span>

          <button
            type="button"
            onClick={() => setRecordRoom((v) => !v)}
            title={
              recordRoom
                ? "The room is being recorded for session notes. Click to stop."
                : "Room recording is off; this session will produce no notes."
            }
            className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] uppercase ${
              recorder.status === "listening"
                ? "border-red-500 text-red-500"
                : `${border} opacity-70`
            }`}
          >
            <Radio className="h-3 w-3" />
            {!recordRoom
              ? "Room recording off"
              : recorder.status === "listening"
                ? "Recording room"
                : recorder.status === "failed"
                  ? "Recording unavailable"
                  : "Starting recording"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === "grid" ? "slide" : "grid"))}
            className={`inline-flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] uppercase ${
              viewMode === "grid"
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Slides [G]</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode((m) => (m === "3d" ? "slide" : "3d"))}
            className={`inline-flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] uppercase ${
              viewMode === "3d"
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">3D Rig</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] uppercase ${
              showTranscript
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Transcript</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] uppercase ${
              showNotes
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notes [N]</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMcpConsole((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 border px-2.5 font-mono text-[11px] uppercase ${
              showMcpConsole
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">MCP State</span>
          </button>

          <div className="hidden items-center gap-2 px-2 font-mono text-[11px] uppercase lg:flex">
            <span>Dark</span>
            <Switch checked={darkStage} onCheckedChange={setDarkStage} />
          </div>

          <Button variant="default" size="sm" onClick={endSession}>
            <MicOff className="h-3.5 w-3.5" />
            End Session
          </Button>
        </div>
      </header>

      {/* MAIN STAGE BODY */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-12">
        <div
          className={`flex flex-col p-6 md:p-8 ${
            showTranscript && (showNotes || showMcpConsole)
              ? "lg:col-span-6"
              : showTranscript || showNotes || showMcpConsole
                ? "lg:col-span-9"
                : "lg:col-span-12"
          }`}
        >
          {viewMode === "grid" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {activeDeck.slides.map((s, idx) => {
                const active = idx === currentSlideIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      goToSlide(idx);
                      setViewMode("slide");
                    }}
                    className={`border p-6 text-left transition-colors ${
                      active
                        ? "border-cobalt bg-cobalt text-white"
                        : `${border} hover:border-cobalt`
                    }`}
                  >
                    <div className="font-mono text-xs uppercase opacity-80">
                      {s.code} · {s.section}
                    </div>
                    <div className="mt-2 font-display text-lg font-bold">
                      {s.title}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : viewMode === "3d" ? (
            <div className={`flex-1 min-h-[480px] border ${border}`}>
              <SpatialStageRig
                slides={activeDeck.slides}
                assets={activeDeck.assets}
                activeSlideIndex={currentSlideIndex}
                activeAssetId={activeAssetId}
                darkStage={darkStage}
                onSelectSlide={(idx) => {
                  goToSlide(idx);
                  setViewMode("slide");
                }}
              />
            </div>
          ) : activeAsset ? (
            <div className="flex-1">
              <AssetOverlayDrawer
                asset={activeAsset}
                popupWindowOpen={popupWindowOpen}
                onRelaunchPopup={() => openAsset(activeAsset.id)}
                onClose={() => closeAsset()}
              />
            </div>
          ) : (
            activeSlide && (
              <div className="flex-1">
                <SlideRenderer
                  slide={activeSlide}
                  totalSlides={activeDeck.slides.length}
                  linkedAsset={slideLinkedAsset}
                  darkStage={darkStage}
                  onTriggerLinkedAsset={() => {
                    if (!slideLinkedAsset) return;
                    if (slideLinkedAsset.kind === "demo") {
                      playDemo(slideLinkedAsset.key);
                    } else {
                      openAsset(slideLinkedAsset.id);
                    }
                  }}
                />
              </div>
            )
          )}
        </div>

        {/* OPTIONAL RIGHT SIDE PANEL: SPEAKER NOTES OR LIVE MCP STATE INSPECTOR */}
        {(showNotes || showMcpConsole) && (
          <aside
            className={`border-t ${border} p-6 lg:col-span-4 lg:border-l lg:border-t-0 space-y-6 text-left`}
          >
            {showNotes && activeSlide && (
              <div className="space-y-2">
                <div className="font-mono text-xs uppercase tracking-wider text-cobalt">
                  SPEAKER NOTES // SLIDE {activeSlide.code}
                </div>
                <p className="font-sans text-base leading-relaxed">
                  {activeSlide.speakerNotes ||
                    "No speaker notes entered for this slide."}
                </p>
              </div>
            )}

            {showMcpConsole && (
              <div className="space-y-3">
                <div className="font-mono text-xs uppercase tracking-wider text-cobalt">
                  WINDOW.__PODIUM_MCP__.get_state()
                </div>
                <pre
                  className={`max-h-[380px] overflow-auto border ${border} p-4 font-mono text-[11px] leading-relaxed`}
                >
                  {JSON.stringify(getStateSnapshot(), null, 2)}
                </pre>
              </div>
            )}
          </aside>
        )}

        {showTranscript && (
          <div className="flex lg:col-span-3">
            <TranscriptPanel
              utterances={recorder.utterances}
              status={recorder.status}
              error={recorder.error}
              backend={recorder.backend}
              dark={darkStage}
            />
          </div>
        )}
      </div>

      {/* BOTTOM STAGE HUD: HEARD INDICATOR + UNDO + ASSET TRIGGERS + UTTERANCE INPUT */}
      <footer className={`shrink-0 border-t ${border} px-6 py-3`}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Live Heard / Action Feedback + Undo */}
          <div className="flex flex-wrap items-center gap-3">
            <span className="bg-cobalt px-2 py-1 font-mono text-[10px] font-bold uppercase text-white">
              STAGE TALLY
            </span>
            {lastCue ? (
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="opacity-60">HEARD:</span>
                <span>&ldquo;{lastCue.utterance}&rdquo;</span>
                <span className="text-cobalt">→ {lastCue.toolCall}</span>
              </div>
            ) : (
              <span className="font-mono text-xs opacity-60">
                Listening for natural presentation cues...
              </span>
            )}

            <Button
              variant={darkStage ? "stage" : "outline"}
              size="sm"
              disabled={!canUndo}
              onClick={undoLastAction}
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo [Z]
            </Button>
          </div>

          {/* Direct Deck & Asset Controls + Utterance Dispatch */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={darkStage ? "stage" : "outline"}
              size="sm"
              onClick={() => prevSlide()}
              disabled={currentSlideIndex === 0 && !activeAssetId}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </Button>
            <Button
              variant={darkStage ? "stage" : "outline"}
              size="sm"
              onClick={() => nextSlide()}
              disabled={
                currentSlideIndex === activeDeck.slides.length - 1 &&
                !activeAssetId
              }
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>

            {activeAssetId ? (
              <Button
                variant="default"
                size="sm"
                onClick={() => closeAsset("Back to presentation")}
              >
                Return to Slides
              </Button>
            ) : (
              activeDeck.assets.map((asset) => (
                <Button
                  key={asset.id}
                  variant={darkStage ? "stage" : "outline"}
                  size="sm"
                  onClick={() => openAsset(asset.id, `Open ${asset.key}`)}
                >
                  Open: {asset.key}
                </Button>
              ))
            )}

            <form onSubmit={handleUtteranceSubmit} className="flex items-center gap-2">
              <Input
                value={utteranceInput}
                onChange={(e) => setUtteranceInput(e.target.value)}
                placeholder="Test voice utterance or cue..."
                className={`h-8 w-56 text-xs ${
                  darkStage
                    ? "border-[#383838] bg-[#141414] text-white placeholder:text-[#737373]"
                    : ""
                }`}
              />
              <Button type="submit" variant="default" size="sm">
                Dispatch
              </Button>
            </form>
          </div>
        </div>
      </footer>
    </div>
  );
}
