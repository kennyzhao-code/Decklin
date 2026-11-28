"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Maximize2, Mic, Minimize2, Radio, Sparkles, X } from "lucide-react";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { SlideTransitionStage } from "@/components/stage/slide-transition";
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { TranscriptPanel } from "@/components/stage/transcript-panel";
import { VoiceBridge } from "@/components/stage/voice-bridge";
import { LiveEditFeed } from "@/components/practice/live-edit-feed";
import { useLiveEdits } from "@/lib/live-edit/use-live-edits";
import { looksLikeNavigation } from "@/lib/live-edit/voice";
import { usePodium } from "@/context/podium-context";
import { useSessionRecorder } from "@/lib/session/use-session-recorder";
import type { SessionAction, TranscriptBackend } from "@/lib/session/types";
import { WAKE_KEYTERMS } from "@/lib/voice/addressed";

interface PresentSurfaceProps {
  deckId?: string;
}

/**
 * Full-screen presentation mode (also used for rehearsal: Practice was merged into it).
 * The stage, VoiceBridge and a minimal corner HUD. "Decklin, <edit>" edits the slide on screen;
 * each edit opens the Live edits sidebar (log, undo, redo), which can be closed again (E).
 */
export function PresentSurface({ deckId }: PresentSurfaceProps) {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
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
    openAsset,
    closeAsset,
    playDemo,
    transcriptLog,
    interpretNaturalUtterance,
  } = usePodium();

  const [recordRoom, setRecordRoom] = useState(true);
  // Debug surface, not a stage surface: recording runs either way.
  const [showTranscript, setShowTranscript] = useState(false);
  const [backend, setBackend] = useState<TranscriptBackend>("deepgram");

  // Recognition hints. Proper nouns and product terms earn their slot; common
  // short words waste it.
  const keyterms = useMemo(() => {
    const seen = new Set<string>();
    return [
      // The wake word first: it decides what stays out of the notes, so it must
      // survive transcription before any deck term does.
      ...WAKE_KEYTERMS,
      activeDeck.title,
      ...activeDeck.slides.flatMap((s) => [s.title, ...s.topicKeywords]),
      ...activeDeck.assets.flatMap((a) => [a.title, a.key, ...a.voiceAliases]),
    ]
      .map((t) => t.trim())
      .filter((t) => {
        const key = t.toLowerCase();
        if (t.length < 4 || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      // Deepgram allows 500 tokens of keyterms and suggests 20-50 terms; full slide titles add up.
      .slice(0, 40);
  }, [activeDeck]);

  const slideForStamp = activeDeck.slides[currentSlideIndex] ?? activeDeck.slides[0];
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

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Live slide editing by voice or typing. A new edit opens the sidebar so the presenter sees what
  // changed and can undo it; the slide flashes when an edit lands.
  const liveEdits = useLiveEdits();
  const [showEdits, setShowEdits] = useState(false);
  const newestEditId = liveEdits.entries[0]?.id;
  useEffect(() => {
    if (newestEditId) setShowEdits(true);
  }, [newestEditId]);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!liveEdits.lastAppliedAt) return;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 900);
    return () => clearTimeout(t);
  }, [liveEdits.lastAppliedAt]);
  // Typed box in the sidebar: navigation runs locally, anything else is an edit.
  const runTyped = (text: string) => {
    if (looksLikeNavigation(text)) interpretNaturalUtterance(text);
    else liveEdits.run(text, "typed");
  };

  // Switch decks only when the URL names a different one: setActiveDeckId also resets the slide to
  // 1, and every voice edit changes `decks`.
  useEffect(() => {
    if (deckId && deckId !== activeDeck.id && decks.some((d) => d.id === deckId)) {
      setActiveDeckId(deckId);
    }
  }, [deckId, decks, activeDeck.id, setActiveDeckId]);

  // Arm mic strictly for the live presentation and attempt native fullscreen: once per visit, not
  // on every deck change (a voice edit changes the deck and used to drop fullscreen and the mic).
  useEffect(() => {
    setMicListening(true);

    const el = stageRef.current;
    if (el && el.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {
        // Browser may require a direct click if navigated asynchronously; user can click Fullscreen icon
      });
    }

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);

    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      setMicListening(false);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [setMicListening]);

  const exitPresentation = () => {
    closeAsset();
    setMicListening(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    const actions: SessionAction[] = transcriptLog.map((cue) => ({
      id: cue.id,
      at: Date.parse(cue.timestamp) || 0,
      utterance: cue.utterance,
      toolCall: cue.toolCall,
      slideIndex: currentSlideIndex,
    }));
    // A session with speech in it is worth reading back; otherwise go where the
    // presenter came from.
    // Everything the voice lane acted on: spoken edits plus stage commands. A
    // sentence that moved the deck was spoken to Decklin, not to the room.
    const executed = liveEdits.entries.map((e) => e.instruction);
    const savedId = recorder.finish(actions, executed);
    router.push(savedId ? `/notes/${savedId}` : `/studio/${activeDeck.id}`);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && stageRef.current?.requestFullscreen) {
      stageRef.current.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Strictly navigation (including clicker PageDown/PageUp) + undo + fullscreen keyboard controls
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Typing in the sidebar's edit box: keys belong to the box, not the stage.
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      // Clickers send PageDown/PageUp.
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        e.preventDefault();
        nextSlide();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        prevSlide();
      } else if (e.key === "Escape") {
        if (activeAssetId) {
          e.preventDefault();
          closeAsset();
        }
        // Esc never ends the session: voice may have just closed the asset, and a second Esc in
        // front of the room would drop the presenter into the editor. Use the X button to exit.
      } else if (e.key.toLowerCase() === "z") {
        // Z / Shift+Z: undo / redo Decklin's last edit on this slide (same as the sidebar).
        e.preventDefault();
        if (e.shiftKey) liveEdits.redoLast();
        else liveEdits.undoLast();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "t") {
        e.preventDefault();
        setShowTranscript((v) => !v);
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setShowEdits((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAssetId, closeAsset, nextSlide, prevSlide, liveEdits.undoLast, liveEdits.redoLast]);

  const activeSlide =
    activeDeck.slides[currentSlideIndex] ?? activeDeck.slides[0];
  const activeAsset = activeDeck.assets.find((a) => a.id === activeAssetId);
  const slideLinkedAsset = activeDeck.assets.find(
    (a) => a.id === activeSlide?.linkedAssetId
  );

  return (
    <div
      ref={stageRef}
      className="fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-hidden bg-[#F8F9FB] p-4 sm:p-6 md:p-8"
    >
      {/* Voice: inside the stage so its status note stays visible in fullscreen. */}
      <VoiceBridge roomSpeech={recordRoom ? recorder : null} edits={liveEdits} />
      {/* Full-Screen Live Slide or Summoned Asset */}
      <div className="relative flex flex-1 gap-4 overflow-hidden">
        <div
          className={`relative flex-1 overflow-hidden rounded-lg transition-shadow duration-500 ${
            flash ? "ring-4 ring-cobalt/40" : "ring-0 ring-transparent"
          }`}
        >
        {activeAsset ? (
          <AssetOverlayDrawer
            asset={activeAsset}
            popupWindowOpen={popupWindowOpen}
            onRelaunchPopup={() => openAsset(activeAsset.id)}
            onClose={() => closeAsset()}
          />
        ) : (
          activeSlide && (
            <SlideTransitionStage
              stageKey={activeSlide.id}
              index={currentSlideIndex}
              transition={activeSlide.transition}
            >
              <SlideRenderer
                slide={activeSlide}
                totalSlides={activeDeck.slides.length}
                linkedAsset={slideLinkedAsset}
                onTriggerLinkedAsset={() => {
                  if (!slideLinkedAsset) return;
                  if (slideLinkedAsset.kind === "demo") {
                    playDemo(slideLinkedAsset.key);
                  } else {
                    openAsset(slideLinkedAsset.id);
                  }
                }}
              />
            </SlideTransitionStage>
          )
        )}
        </div>

        {showEdits && (
          <aside className="flex w-80 shrink-0 flex-col overflow-y-auto rounded-lg border border-rule bg-white/95 p-4 text-ink">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowEdits(false)}
                title="Hide edits (E)"
                aria-label="Hide live edits"
                className="rounded-md p-1 text-ink-muted hover:bg-paper-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <LiveEditFeed
              entries={liveEdits.entries}
              canUndo={liveEdits.canUndo}
              onUndo={liveEdits.undo}
              canRedo={liveEdits.canRedo}
              onRedo={liveEdits.redo}
              onSubmit={runTyped}
            />
          </aside>
        )}

        {showTranscript && (
          <div className="hidden w-80 shrink-0 bg-white/95 text-ink lg:flex">
            <TranscriptPanel
              utterances={recorder.utterances}
              status={recorder.status}
              error={recorder.error}
              backend={recorder.backend}
              dark={false}
            />
          </div>
        )}
      </div>

      {/* Discreet Minimal Floating Corner Pill (No fluff, read-only live stage) */}
      <div className="pointer-events-auto fixed bottom-5 right-5 flex items-center gap-2 rounded-md border border-rule bg-white/95 px-3 py-1.5 text-ink">
        <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-cobalt">
          <Mic className="h-3.5 w-3.5" />
          <span>{micListening ? "Live" : "Paused"}</span>
        </span>

        <button
          type="button"
          onClick={() => setRecordRoom((v) => !v)}
          title={
            recordRoom
              ? "The room is being recorded for session notes. Click to stop. Press T for the transcript."
              : "Room recording is off; this session will produce no notes."
          }
          className={`inline-flex items-center gap-1.5 border-l border-rule pl-2 font-sans text-xs ${
            recorder.status === "listening" ? "text-ink" : "text-ink-muted hover:text-ink"
          }`}
        >
          {/* The dot is the state. Connecting says nothing: a pill that reads
              "Starting" for the first seconds of a pitch looks stalled. */}
          {recordRoom && recorder.status === "listening" ? (
            <span className="inline-block h-2 w-2 rounded-full bg-red-600" />
          ) : (
            <Radio className="h-3.5 w-3.5" />
          )}
          <span>
            {!recordRoom
              ? "Not recording"
              : recorder.status === "listening"
                ? "Recording"
                : recorder.status === "failed"
                  ? "No transcript"
                  : "Recording"}
          </span>
        </button>

        {/* Previous / next slide (same as ← → and a clicker). */}
        <span className="inline-flex items-center gap-0.5 border-l border-rule pl-1.5">
          <button
            type="button"
            onClick={() => prevSlide()}
            disabled={currentSlideIndex === 0 && !activeAssetId}
            title="Previous slide (←)"
            aria-label="Previous slide"
            className="rounded p-0.5 text-ink-muted hover:bg-paper-subtle hover:text-ink disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[2.5rem] text-center font-sans text-xs tabular-nums text-ink-muted">
            {currentSlideIndex + 1} / {activeDeck.slides.length}
          </span>
          <button
            type="button"
            onClick={() => nextSlide()}
            disabled={currentSlideIndex >= activeDeck.slides.length - 1 && !activeAssetId}
            title="Next slide (→)"
            aria-label="Next slide"
            className="rounded p-0.5 text-ink-muted hover:bg-paper-subtle hover:text-ink disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>

        <button
          type="button"
          onClick={() => setShowEdits((v) => !v)}
          title={showEdits ? "Hide live edits (E)" : "Show live edits (E)"}
          className={`inline-flex items-center gap-1 border-l border-rule pl-2 font-sans text-xs ${
            showEdits ? "text-cobalt" : "text-ink-muted hover:text-ink"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Edits{liveEdits.entries.length > 0 ? ` (${liveEdits.entries.length})` : ""}</span>
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? "Exit fullscreen (F)" : "Enter fullscreen (F)"}
          className="border-l border-rule pl-2 text-ink-muted hover:text-ink"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={exitPresentation}
          title="End presentation"
          className="border-l border-rule pl-2 text-ink-muted hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
