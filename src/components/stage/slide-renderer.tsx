"use client";

import React from "react";
import { PitchAsset, PitchSlide } from "@/lib/pitch-data";
import { ArrowUpRight, Globe, MonitorPlay, Table2 } from "lucide-react";
import { CanvasSlideView } from "@/components/stage/canvas-slide";

interface SlideRendererProps {
  slide: PitchSlide;
  totalSlides: number;
  linkedAsset?: PitchAsset;
  darkStage?: boolean;
  compact?: boolean;
  onTriggerLinkedAsset?: () => void;
}

export function SlideRenderer({
  slide,
  totalSlides,
  linkedAsset,
  darkStage = false,
  compact = false,
  onTriggerLinkedAsset,
}: SlideRendererProps) {
  const bg = darkStage ? "bg-[#111318] text-white" : "bg-white text-ink";
  const border = darkStage ? "border-[#262932]" : "border-rule";
  const mutedText = darkStage ? "text-[#9CA3AF]" : "text-ink-muted";
  const subtleBg = darkStage ? "bg-[#181B22]" : "bg-paper-subtle";

  // Free-form slides render exactly as designed in the editor.
  if (slide.layout === "canvas") {
    return (
      <div className="relative h-full w-full">
        <CanvasSlideView
          slide={slide}
          fit={compact ? "width" : "contain"}
          className={`rounded-lg border ${border}`}
        />
        {linkedAsset && onTriggerLinkedAsset && (
          <button
            type="button"
            onClick={onTriggerLinkedAsset}
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-md bg-cobalt px-3 py-1 font-sans text-xs font-medium text-white opacity-80 transition-opacity hover:opacity-100"
          >
            <span>Open {linkedAsset.key}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <article
      className={`flex h-full w-full flex-col justify-between rounded-lg border ${border} ${bg}`}
    >
      {/* Slide Header Bar */}
      <header
        className={`flex items-center justify-between border-b ${border} px-6 py-3.5`}
      >
        <div className="flex items-center gap-3">
          <span className="rounded-sm bg-cobalt-soft px-2 py-0.5 font-mono text-xs font-semibold text-cobalt">
            {slide.code} / {String(totalSlides).padStart(2, "0")}
          </span>
          <span className={`font-sans text-xs font-medium ${mutedText}`}>
            {slide.section}
          </span>
        </div>

        {linkedAsset && (
          <button
            type="button"
            onClick={onTriggerLinkedAsset}
            className="inline-flex items-center gap-1.5 rounded-md bg-cobalt px-3 py-1 font-sans text-xs font-medium text-white transition-colors hover:bg-cobalt-hover"
          >
            {linkedAsset.kind === "spreadsheet" ? (
              <Table2 className="h-3.5 w-3.5" />
            ) : linkedAsset.kind === "demo" || linkedAsset.kind === "video" ? (
              <MonitorPlay className="h-3.5 w-3.5" />
            ) : (
              <Globe className="h-3.5 w-3.5" />
            )}
            <span>Open {linkedAsset.key}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </header>

      {/* Main Slide Content */}
      <div
        className={`flex flex-1 flex-col justify-between ${
          compact ? "p-6 gap-5" : "p-8 md:p-12 gap-8"
        }`}
      >
        {slide.layout === "image" && slide.imageUrl ? (
          <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-between text-left lg:col-span-4">
              <div className="space-y-3">
                <h2
                  className={`font-display font-bold tracking-tight ${
                    compact ? "text-2xl" : "text-3xl md:text-4xl"
                  }`}
                >
                  {slide.title}
                </h2>
                {slide.subtitle && (
                  <p className={`font-sans text-base ${mutedText}`}>
                    {slide.subtitle}
                  </p>
                )}
              </div>
            </div>
            <div
              className={`relative flex items-center justify-center overflow-hidden rounded-md border ${border} ${subtleBg} p-4 lg:col-span-8`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={slide.imageUrl}
                alt={slide.title}
                className="max-h-[420px] w-auto object-contain"
              />
            </div>
          </div>
        ) : slide.layout === "html-artifact" ? (
          <div className="flex flex-1 flex-col justify-between gap-6 text-left">
            <div className="space-y-2">
              <h2
                className={`font-display font-bold tracking-tight ${
                  compact ? "text-2xl" : "text-3xl md:text-4xl"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p className={`font-sans text-base ${mutedText}`}>
                  {slide.subtitle}
                </p>
              )}
            </div>
            <div
              className="flex-1"
              dangerouslySetInnerHTML={{
                __html:
                  slide.htmlSnippet ||
                  `<div style="padding:24px;border:1px solid currentColor;border-radius:6px;font-family:sans-serif;">Empty HTML Artifact</div>`,
              }}
            />
          </div>
        ) : (
          <>
            <div className="max-w-4xl space-y-3 text-left">
              <h2
                className={`font-display font-bold leading-[1.1] tracking-tight ${
                  compact
                    ? "text-2xl md:text-3xl"
                    : "text-4xl sm:text-5xl lg:text-[68px]"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  className={`max-w-3xl text-left font-sans leading-relaxed ${
                    compact ? "text-sm" : "text-lg md:text-2xl"
                  } ${mutedText}`}
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
              {slide.bullets.length > 0 && (
                <ul
                  className={`space-y-3 text-left ${
                    slide.stats && slide.stats.length > 0
                      ? "lg:col-span-7"
                      : "lg:col-span-12"
                  }`}
                >
                  {slide.bullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className={`flex items-start gap-3 border-t ${border} pt-3 text-left`}
                    >
                      <span className="mt-2 inline-block h-2 w-2 shrink-0 rounded-full bg-cobalt" />
                      <span
                        className={`font-sans ${
                          compact ? "text-sm" : "text-lg md:text-2xl"
                        }`}
                      >
                        {bullet}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {slide.stats && slide.stats.length > 0 && (
                <div
                  className={`grid grid-cols-1 ${
                    slide.stats.length === 1
                      ? "sm:grid-cols-1"
                      : slide.stats.length === 2
                      ? "sm:grid-cols-2"
                      : "sm:grid-cols-3"
                  } overflow-hidden rounded-md border ${border} lg:col-span-5`}
                >
                  {slide.stats.map((st, idx) => (
                    <div
                      key={`${st.label}-${idx}`}
                      className={`flex flex-col justify-between p-4 text-left ${subtleBg} ${
                        idx < (slide.stats?.length ?? 0) - 1
                          ? `border-b sm:border-b-0 sm:border-r ${border}`
                          : ""
                      }`}
                    >
                      <span className={`font-sans text-sm font-medium ${mutedText}`}>
                        {st.label}
                      </span>
                      <span
                        className={`mt-1.5 font-display font-bold leading-none tracking-tight ${
                          compact ? "text-2xl" : "text-3xl md:text-4xl xl:text-5xl"
                        }`}
                      >
                        {st.value}
                      </span>
                      {st.delta && (
                        <span className="mt-1 font-sans text-xs font-medium text-cobalt">
                          {st.delta}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Subtle Footer */}
      {linkedAsset && (
        <footer
          className={`flex flex-wrap items-center justify-between gap-4 border-t ${border} ${subtleBg} px-6 py-2.5 rounded-b-lg`}
        >
          <span className={`font-sans text-xs ${mutedText}`}>
            Voice triggers:{" "}
            <strong className={darkStage ? "text-white" : "text-ink"}>
              {linkedAsset.voiceAliases.slice(0, 3).join(", ")}
            </strong>
          </span>
        </footer>
      )}
    </article>
  );
}
