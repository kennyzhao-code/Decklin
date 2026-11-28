"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Maximize2, Mic, Minimize2, Undo2, X } from "lucide-react";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { VoiceBridge } from "@/components/stage/voice-bridge";
import { usePodium } from "@/context/podium-context";

interface PresentSurfaceProps {
  deckId?: string;
}

/**
 * Locked-down, true full-screen live presentation mode.
 * Zero editing controls, zero sidebars, zero fluff — just the stage, VoiceBridge, and a minimal corner HUD.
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
    undoLastAction,
    canUndo,
    lastCue,
  } = usePodium();

  const [isFullscreen, setIsFullscreen] = useState(false);

  // Select the deck from the URL (re-runs when saved decks load or change).
  useEffect(() => {
    if (deckId && decks.some((d) => d.id === deckId)) {
      setActiveDeckId(deckId);
    }
  }, [deckId, decks, setActiveDeckId]);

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
    router.push(`/studio/${activeDeck.id}`);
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
      } else if (e.key.toLowerCase() === "z" && canUndo) {
        e.preventDefault();
        undoLastAction();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAssetId, canUndo, closeAsset, nextSlide, prevSlide, undoLastAction]);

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
      <VoiceBridge />
      {/* Full-Screen Live Slide or Summoned Asset */}
      <div className="relative flex-1 overflow-hidden">
        {activeAsset ? (
          <AssetOverlayDrawer
            asset={activeAsset}
            popupWindowOpen={popupWindowOpen}
            onRelaunchPopup={() => openAsset(activeAsset.id)}
            onClose={() => closeAsset()}
          />
        ) : (
          activeSlide && (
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
          )
        )}
      </div>

      {/* Discreet Minimal Floating Corner Pill (No fluff, read-only live stage) */}
      <div className="pointer-events-auto fixed bottom-5 right-5 flex items-center gap-2 rounded-md border border-rule bg-white/95 px-3 py-1.5 text-ink">
        <span className="inline-flex items-center gap-1.5 font-sans text-xs font-medium text-cobalt">
          <Mic className="h-3.5 w-3.5" />
          <span>{micListening ? "Live" : "Paused"}</span>
        </span>

        {lastCue && (
          <span className="hidden max-w-[220px] truncate border-l border-rule pl-2 font-sans text-xs text-ink-muted sm:inline">
            {lastCue.utterance}
          </span>
        )}

        {canUndo && (
          <button
            type="button"
            onClick={undoLastAction}
            title="Undo last cue (Z)"
            className="inline-flex items-center gap-1 border-l border-rule pl-2 font-sans text-xs text-ink-muted hover:text-ink"
          >
            <Undo2 className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>
        )}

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
