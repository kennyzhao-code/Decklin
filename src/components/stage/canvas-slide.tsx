"use client";

import React, { useMemo } from "react";
import type { PitchSlide, SlideElement, TextElement } from "@/lib/pitch-data";
import { FONT_STACKS, safeImageSrc, sanitizeRichText, scaledPx } from "@/lib/canvas";

/** Classes so lists inside text boxes keep their bullets (Tailwind resets them). */
export const RICH_TEXT_CLASSES =
  "[&_ul]:list-disc [&_ul]:pl-[1.2em] [&_ol]:list-decimal [&_ol]:pl-[1.2em] [&_li]:my-[0.2em] break-words";

export function textBoxStyle(el: TextElement): React.CSSProperties {
  return {
    fontSize: scaledPx(el.fontSize),
    fontFamily: FONT_STACKS[el.fontFamily],
    color: el.color,
    textAlign: el.align,
    lineHeight: 1.25,
    justifyContent:
      el.verticalAlign === "middle" ? "center" : el.verticalAlign === "bottom" ? "flex-end" : "flex-start",
    background: el.fill,
    padding: scaledPx(8),
  };
}

export const boxStyle = (el: SlideElement): React.CSSProperties => ({
  position: "absolute",
  left: `${el.x}%`,
  top: `${el.y}%`,
  width: `${el.w}%`,
  height: `${el.h}%`,
});

/** Draws one element's content (no positioning). Shared by the viewer and the editor. */
export function ElementContent({ el }: { el: SlideElement }) {
  const html = useMemo(() => (el.type === "text" ? sanitizeRichText(el.html) : ""), [el]);
  if (el.type === "text") {
    return (
      <div
        className={`flex h-full w-full flex-col overflow-hidden ${RICH_TEXT_CLASSES}`}
        style={textBoxStyle(el)}
      >
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    );
  }
  if (el.type === "image") {
    const src = safeImageSrc(el.src);
    return src ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={el.alt}
        draggable={false}
        className="h-full w-full select-none"
        style={{ objectFit: el.fit }}
      />
    ) : (
      <div className="flex h-full w-full items-center justify-center bg-paper-subtle text-xs text-ink-muted">
        Image unavailable
      </div>
    );
  }
  return (
    <div
      className="h-full w-full"
      style={{
        background: el.fill,
        border: el.stroke ? `${scaledPx(2)} solid ${el.stroke}` : undefined,
        borderRadius: el.shape === "ellipse" ? "50%" : scaledPx(6),
      }}
    />
  );
}

interface CanvasSlideViewProps {
  slide: PitchSlide;
  /** "width": fill the parent's width (thumbnails, editor). "contain": fit inside the parent box. */
  fit?: "width" | "contain";
  className?: string;
}

/** Read-only render of a canvas slide at any size. */
export function CanvasSlideView({ slide, fit = "width", className = "" }: CanvasSlideViewProps) {
  const surface = (
    <div
      className={`relative aspect-video overflow-hidden [container-type:inline-size] ${
        fit === "width" ? "w-full" : ""
      } ${className}`}
      style={{
        background: slide.background ?? "#FFFFFF",
        width: fit === "contain" ? "min(100cqw, calc(100cqh * 16 / 9))" : undefined,
      }}
    >
      {(slide.elements ?? []).map((el) => (
        <div key={el.id} style={boxStyle(el)}>
          <ElementContent el={el} />
        </div>
      ))}
    </div>
  );
  if (fit === "width") return surface;
  return (
    <div className="flex h-full w-full items-center justify-center [container-type:size]">{surface}</div>
  );
}
