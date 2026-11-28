"use client";

import React from "react";
import { PitchAsset, PitchSlide } from "@/lib/pitch-data";
import { ArrowUpRight, Globe, MonitorPlay, Table2 } from "lucide-react";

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
  const bg = darkStage ? "bg-[#0A0A0A] text-white" : "bg-white text-ink";
  const border = darkStage ? "border-[#2E2E2E]" : "border-ink";
  const mutedText = darkStage ? "text-[#A3A3A3]" : "text-ink-muted";
  const subtleBg = darkStage ? "bg-[#141414]" : "bg-paper-subtle";

  return (
    <article
      className={`flex h-full w-full flex-col justify-between border ${border} ${bg}`}
    >
      {/* Slide Header Bar */}
      <header
        className={`flex items-center justify-between border-b ${border} px-6 py-4`}
      >
        <div className="flex items-center gap-4">
          <span className="bg-cobalt px-2 py-1 font-mono text-xs font-semibold text-white">
            {slide.code} / {String(totalSlides).padStart(2, "0")}
          </span>
          <span className="font-mono text-xs uppercase tracking-widest">
            {slide.section}
          </span>
        </div>

        {linkedAsset && (
          <button
            type="button"
            onClick={onTriggerLinkedAsset}
            className="inline-flex items-center gap-2 border border-cobalt bg-cobalt px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-white transition-colors hover:bg-white hover:text-cobalt"
          >
            {linkedAsset.kind === "spreadsheet" ? (
              <Table2 className="h-3.5 w-3.5" />
            ) : linkedAsset.kind === "demo" || linkedAsset.kind === "video" ? (
              <MonitorPlay className="h-3.5 w-3.5" />
            ) : (
              <Globe className="h-3.5 w-3.5" />
            )}
            <span>ASSET: {linkedAsset.key}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        )}
      </header>

      {/* Main Slide Content */}
      <div
        className={`flex flex-1 flex-col justify-between ${
          compact ? "p-6 gap-6" : "p-8 md:p-12 gap-8"
        }`}
      >
        {slide.layout === "image" && slide.imageUrl ? (
          <div className="grid flex-1 grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="flex flex-col justify-between text-left lg:col-span-4">
              <div className="space-y-4">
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
              className={`relative flex items-center justify-center overflow-hidden border ${border} ${subtleBg} p-4 lg:col-span-8`}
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
                  `<div style="padding:24px;border:1px solid currentColor;font-family:monospace;">Empty HTML Artifact</div>`,
              }}
            />
          </div>
        ) : (
          <>
            <div className="max-w-4xl space-y-4 text-left">
              <h2
                className={`font-display font-bold leading-[1.06] tracking-tight ${
                  compact
                    ? "text-2xl md:text-3xl"
                    : "text-3xl sm:text-4xl lg:text-[52px]"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  className={`max-w-3xl text-left font-sans leading-relaxed ${
                    compact ? "text-sm" : "text-base md:text-xl"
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
                      className={`flex items-start gap-4 border-t ${border} pt-3 text-left`}
                    >
                      <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 bg-cobalt" />
                      <span
                        className={`font-sans ${
                          compact ? "text-sm" : "text-base md:text-lg"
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
                  } border ${border} lg:col-span-5`}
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
                      <span
                        className={`font-mono text-[10px] uppercase tracking-wider ${mutedText}`}
                      >
                        {st.label}
                      </span>
                      <span
                        className={`mt-2 font-display font-bold tracking-tight ${
                          compact ? "text-2xl" : "text-3xl md:text-4xl"
                        }`}
                      >
                        {st.value}
                      </span>
                      {st.delta && (
                        <span className="mt-1 font-mono text-xs text-cobalt">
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

      {/* Minimal Technical Footer */}
      <footer
        className={`flex flex-wrap items-center justify-between gap-4 border-t ${border} ${subtleBg} px-6 py-2.5`}
      >
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span className={mutedText}>KEYWORDS:</span>
          <span>
            {slide.topicKeywords.length > 0
              ? slide.topicKeywords.join(", ")
              : slide.section.toLowerCase()}
          </span>
        </div>
        {linkedAsset && (
          <span className={`font-mono text-[11px] ${mutedText}`}>
            VOICE ALIASES:{" "}
            <strong className={darkStage ? "text-white" : "text-ink"}>
              {linkedAsset.voiceAliases.slice(0, 2).join(", ")}
            </strong>
          </span>
        )}
      </footer>
    </article>
  );
}
