"use client";

import React, { useEffect, useState } from "react";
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
  StickyNote,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { VoiceBridge } from "@/components/stage/voice-bridge";
import { usePodium } from "@/context/podium-context";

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
  } = usePodium();

  const [darkStage, setDarkStage] = useState(true);
  const [viewMode, setViewMode] = useState<"slide" | "grid" | "3d">("slide");
  const [showNotes, setShowNotes] = useState(false);
  const [showMcpConsole, setShowMcpConsole] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [utteranceInput, setUtteranceInput] = useState("");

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
    router.push(`/studio/${activeDeck.id}`);
  };

  // Voice can open an asset while the grid or 3D view is up: show it.
  useEffect(() => {
    if (activeAssetId) setViewMode("slide");
  }, [activeAssetId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      // Clickers send PageDown/PageUp.
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        nextSlide();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        prevSlide();
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (activeAssetId) {
          closeAsset();
        } else if (viewMode !== "slide") {
          setViewMode("slide");
        }
        // Esc never ends the session: voice may have just closed the asset, and a second Esc in
        // front of the room would drop the presenter into the editor. Use End Session instead.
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

  const shell = darkStage ? "bg-[#0B0D11] text-white" : "bg-[#F8F9FB] text-ink";
  const border = darkStage ? "border-[#262932]" : "border-rule";

  return (
    <div className={`flex min-h-screen w-full flex-col ${shell}`}>
      <VoiceBridge />
      {/* Top Stage Bar */}
      <header
        className={`flex h-14 shrink-0 items-center justify-between border-b ${border} px-4 sm:px-6`}
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-md bg-cobalt px-3 py-1 font-sans text-xs font-medium text-white">
            <Mic className="h-3.5 w-3.5" />
            <span>{micListening ? "Mic active" : "Standby"}</span>
          </div>

          <span className="font-display text-sm font-semibold">
            {activeDeck.title}
          </span>

          <span className="rounded-sm border border-current/20 px-2 py-0.5 font-mono text-xs opacity-75">
            {formatClock(elapsed)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === "grid" ? "slide" : "grid"))}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-sans text-xs font-medium ${
              viewMode === "grid"
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Grid className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">All slides</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode((m) => (m === "3d" ? "slide" : "3d"))}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-sans text-xs font-medium ${
              viewMode === "3d"
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">3D View</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-sans text-xs font-medium ${
              showNotes
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMcpConsole((v) => !v)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-sans text-xs font-medium ${
              showMcpConsole
                ? "border-cobalt bg-cobalt text-white"
                : `${border} hover:border-cobalt`
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">State</span>
          </button>

          <div className="hidden items-center gap-2 px-2 font-sans text-xs lg:flex">
            <span className="opacity-75">Dark stage</span>
            <Switch checked={darkStage} onCheckedChange={setDarkStage} />
          </div>

          <Button variant="default" size="sm" onClick={endSession}>
            <MicOff className="h-3.5 w-3.5" />
            End session
          </Button>
        </div>
      </header>

      {/* Main Stage Body */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-12">
        <div
          className={`flex flex-col p-4 sm:p-6 md:p-8 ${
            showNotes || showMcpConsole ? "lg:col-span-8" : "lg:col-span-12"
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
                    className={`rounded-lg border p-5 text-left transition-colors ${
                      active
                        ? "border-cobalt bg-cobalt text-white"
                        : `${border} hover:border-cobalt`
                    }`}
                  >
                    <div className="font-mono text-xs opacity-75">
                      {s.code} · {s.section}
                    </div>
                    <div className="mt-1.5 font-display text-lg font-semibold">
                      {s.title}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : viewMode === "3d" ? (
            <div
              className={`flex-1 min-h-[480px] overflow-hidden rounded-lg border ${border}`}
            >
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

        {(showNotes || showMcpConsole) && (
          <aside
            className={`border-t ${border} p-6 lg:col-span-4 lg:border-l lg:border-t-0 space-y-6 text-left`}
          >
            {showNotes && activeSlide && (
              <div className="space-y-2">
                <div className="font-sans text-xs font-semibold text-cobalt">
                  Speaker notes · Slide {activeSlide.code}
                </div>
                <p className="font-sans text-sm leading-relaxed">
                  {activeSlide.speakerNotes ||
                    "No speaker notes entered for this slide."}
                </p>
              </div>
            )}

            {showMcpConsole && (
              <div className="space-y-2">
                <div className="font-sans text-xs font-semibold text-cobalt">
                  Live stage state (MCP)
                </div>
                <pre
                  className={`max-h-[380px] overflow-auto rounded-md border ${border} p-4 font-mono text-[11px] leading-relaxed`}
                >
                  {JSON.stringify(getStateSnapshot(), null, 2)}
                </pre>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Stage Controls */}
      <footer className={`shrink-0 border-t ${border} px-4 py-3 sm:px-6`}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            {lastCue ? (
              <div className="flex flex-wrap items-center gap-2 font-sans text-xs">
                <span className="rounded-sm bg-cobalt-soft px-2 py-0.5 font-medium text-cobalt">
                  Last cue
                </span>
                <span>&ldquo;{lastCue.utterance}&rdquo;</span>
                <span className="font-mono text-cobalt">{lastCue.toolCall}</span>
              </div>
            ) : (
              <span className="font-sans text-xs opacity-65">
                Listening for presentation cues...
              </span>
            )}

            <Button
              variant={darkStage ? "stage" : "outline"}
              size="sm"
              disabled={!canUndo}
              onClick={undoLastAction}
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={darkStage ? "stage" : "outline"}
              size="sm"
              onClick={() => prevSlide()}
              disabled={currentSlideIndex === 0 && !activeAssetId}
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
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
                Back to slides
              </Button>
            ) : (
              activeDeck.assets.map((asset) => (
                <Button
                  key={asset.id}
                  variant={darkStage ? "stage" : "outline"}
                  size="sm"
                  onClick={() => openAsset(asset.id, `Open ${asset.key}`)}
                >
                  Open {asset.key}
                </Button>
              ))
            )}

            <form onSubmit={handleUtteranceSubmit} className="flex items-center gap-2">
              <Input
                value={utteranceInput}
                onChange={(e) => setUtteranceInput(e.target.value)}
                placeholder="Test a voice command..."
                className={`h-8 w-52 text-xs ${
                  darkStage
                    ? "border-[#2E323D] bg-[#161920] text-white placeholder:text-[#717680]"
                    : ""
                }`}
              />
              <Button type="submit" variant="default" size="sm">
                Send
              </Button>
            </form>
          </div>
        </div>
      </footer>
    </div>
  );
}
