"use client";

import React, { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SlideTransitionStage } from "@/components/stage/slide-transition";
import { SLIDE_TRANSITIONS, type SlideTransition } from "@/lib/pitch-data";

interface TransitionPickerProps {
  slideCode: string;
  slideTitle: string;
  previousTitle?: string;
  value: SlideTransition;
  onChange: (value: SlideTransition) => void;
  onApplyToAll: () => void;
}

function MockSlide({ title, label, accent }: { title: string; label: string; accent?: boolean }) {
  return (
    <div
      className={`flex h-full w-full flex-col justify-between rounded-md border p-3 text-left ${
        accent ? "border-cobalt bg-cobalt text-white" : "border-rule bg-white text-ink"
      }`}
    >
      <span className={`font-mono text-[10px] ${accent ? "opacity-80" : "text-ink-muted"}`}>
        {label}
      </span>
      <span className="line-clamp-2 font-display text-sm font-semibold leading-tight">{title}</span>
    </div>
  );
}

/** One play-through: shows the previous slide, then transitions to this one. */
function PreviewRun({
  transition,
  slideCode,
  slideTitle,
  previousTitle,
}: Omit<TransitionPickerProps, "value" | "onChange" | "onApplyToAll"> & {
  transition: SlideTransition;
}) {
  const [showNext, setShowNext] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setShowNext(true), 350);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <SlideTransitionStage
      stageKey={showNext ? "next" : "prev"}
      index={showNext ? 1 : 0}
      transition={transition}
      className="rounded-md"
    >
      {showNext ? (
        <MockSlide title={slideTitle || "Untitled slide"} label={`Slide ${slideCode}`} accent />
      ) : (
        <MockSlide title={previousTitle ?? "Previous slide"} label="Previous" />
      )}
    </SlideTransitionStage>
  );
}

export function TransitionPicker({
  slideCode,
  slideTitle,
  previousTitle,
  value,
  onChange,
  onApplyToAll,
}: TransitionPickerProps) {
  // Bumping the run remounts the preview, which replays it from the previous slide.
  const [run, setRun] = useState(0);
  const replay = () => setRun((n) => n + 1);

  return (
    <div className="space-y-3 rounded-md border border-rule bg-paper-subtle p-3.5 text-left">
      <div className="flex items-center justify-between">
        <label className="font-sans text-xs font-semibold text-ink">
          Transition into slide {slideCode}
        </label>
        <button
          type="button"
          onClick={replay}
          disabled={value === "none"}
          className="inline-flex items-center gap-1 font-sans text-xs text-cobalt hover:underline disabled:text-ink-muted disabled:no-underline"
        >
          <Play className="h-3 w-3" />
          Preview
        </button>
      </div>

      <div className="aspect-video w-full">
        <PreviewRun
          key={`${value}-${run}`}
          transition={value}
          slideCode={slideCode}
          slideTitle={slideTitle}
          previousTitle={previousTitle}
        />
      </div>

      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Slide transition">
        {SLIDE_TRANSITIONS.map((t) => {
          const selected = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={selected}
              title={t.hint}
              onClick={() => (selected ? replay() : onChange(t.value))}
              className={`rounded-md border px-2 py-1.5 font-sans text-xs font-medium transition-colors ${
                selected
                  ? "border-cobalt bg-cobalt text-white"
                  : "border-rule bg-white text-ink hover:border-cobalt"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="font-sans text-xs text-ink-muted">
          Plays in Practice and Present. Going back reverses it.
        </p>
        <Button variant="outline" size="sm" onClick={onApplyToAll}>
          Apply to all
        </Button>
      </div>
    </div>
  );
}
