"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SlideTransition } from "@/lib/pitch-data";

/** Total run time per transition, in ms. Keyframes live in globals.css. */
const DURATION: Record<Exclude<SlideTransition, "none">, number> = {
  fade: 450,
  push: 550,
  zoom: 500,
  wipe: 600,
  flip: 700,
};

const EASE = "cubic-bezier(0.22, 0.7, 0.2, 1)";

function layerAnimations(
  type: Exclude<SlideTransition, "none">,
  dir: 1 | -1
): { enter: string; exit?: string } {
  const ms = DURATION[type];
  switch (type) {
    case "fade":
      return {
        enter: `slide-fade-in ${ms}ms ease-out both`,
        exit: `slide-fade-out ${ms}ms ease-out both`,
      };
    case "push":
      return {
        enter: `slide-push-in ${ms}ms ${EASE} both`,
        exit: `slide-push-out ${ms}ms ${EASE} both`,
      };
    case "zoom":
      return {
        enter: `slide-zoom-in ${ms}ms ${EASE} both`,
        exit: `slide-zoom-out ${ms}ms ${EASE} both`,
      };
    case "wipe":
      // The old slide stays put underneath while the new one is uncovered.
      return { enter: `${dir > 0 ? "slide-wipe-in" : "slide-wipe-in-rev"} ${ms}ms ${EASE} both` };
    case "flip":
      // Old slide turns away in the first half, new slide turns in during the second.
      return {
        enter: `slide-flip-in ${ms / 2}ms ease-out ${ms / 2}ms both`,
        exit: `slide-flip-out ${ms / 2}ms ease-in both`,
      };
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

interface Run {
  id: number;
  outgoing: React.ReactNode;
  type: Exclude<SlideTransition, "none">;
  dir: 1 | -1;
}

interface SlideTransitionStageProps {
  /** Identity of what is on stage. Changing it plays a transition. */
  stageKey: string;
  /** Position in the deck; decides whether we are moving forward or back. */
  index: number;
  /** The transition of the slide now on stage. */
  transition?: SlideTransition;
  children: React.ReactNode;
  className?: string;
}

/**
 * Plays a transition whenever `stageKey` changes. Moving forward uses the incoming slide's
 * transition; stepping back replays the outgoing slide's transition in reverse, as
 * PowerPoint and Keynote do.
 */
export function SlideTransitionStage({
  stageKey,
  index,
  transition = "none",
  children,
  className = "",
}: SlideTransitionStageProps) {
  const last = useRef({ key: stageKey, index, transition, node: children });
  const [run, setRun] = useState<Run | null>(null);

  // Layout effect so the outgoing layer is in place before the browser paints the new slide.
  useLayoutEffect(() => {
    const prev = last.current;
    if (prev.key !== stageKey) {
      const dir: 1 | -1 = index >= prev.index ? 1 : -1;
      const type = dir > 0 ? transition : prev.transition;
      setRun(
        type === "none" || prefersReducedMotion()
          ? null
          : { id: Date.now(), outgoing: prev.node, type, dir }
      );
    }
    last.current = { key: stageKey, index, transition, node: children };
  });

  useEffect(() => {
    if (!run) return;
    const t = window.setTimeout(() => setRun(null), DURATION[run.type] + 80);
    return () => window.clearTimeout(t);
  }, [run]);

  const anims = run ? layerAnimations(run.type, run.dir) : null;
  const layer = "min-h-0 min-w-0 [grid-area:1/1] [backface-visibility:hidden]";

  return (
    <div
      className={`grid h-full w-full overflow-hidden ${className}`}
      style={{ "--slide-dir": run?.dir ?? 1 } as React.CSSProperties}
    >
      {run && (
        <div
          key={`out-${run.id}`}
          aria-hidden
          className={`pointer-events-none ${layer}`}
          style={{ animation: anims?.exit }}
        >
          {run.outgoing}
        </div>
      )}
      <div
        key={`in-${stageKey}`}
        className={`relative ${layer}`}
        style={{ animation: anims?.enter }}
      >
        {children}
      </div>
    </div>
  );
}
