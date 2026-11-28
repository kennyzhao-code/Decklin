import type { PitchSlide, SlideElement, TextElement } from "@/lib/pitch-data";
import { clamp, followTitle, makeShape, makeText, plainText, sanitizeRichText } from "@/lib/canvas";
import type { EditOp } from "./schema";

const HEX = /^#[0-9a-f]{6}$/i;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The slide as Claude sees it: no image data, rounded numbers, text as simple HTML. */
export function slideForModel(slide: PitchSlide) {
  const base = {
    layout: slide.layout,
    title: slide.title,
    speakerNotes: slide.speakerNotes,
    transition: slide.transition ?? "none",
  };
  if (slide.layout === "canvas") {
    return {
      ...base,
      background: slide.background ?? "#FFFFFF",
      elements: (slide.elements ?? []).map((e, i) => {
        const geo = { id: e.id, type: e.type, layer: i, x: r1(e.x), y: r1(e.y), w: r1(e.w), h: r1(e.h) };
        if (e.type === "text")
          return { ...geo, html: e.html, fontSize: e.fontSize, fontFamily: e.fontFamily, color: e.color, align: e.align, fill: e.fill ?? null };
        if (e.type === "image") return { ...geo, alt: e.alt };
        return { ...geo, shape: e.shape, fill: e.fill };
      }),
    };
  }
  return { ...base, subtitle: slide.subtitle, bullets: slide.bullets, stats: slide.stats ?? [] };
}

const toggleTag = (html: string, tag: "b" | "i" | "u", on: boolean) => {
  const re = new RegExp(`</?${tag === "b" ? "(b|strong)" : tag === "i" ? "(i|em)" : "u"}>`, "gi");
  const stripped = html.replace(re, "");
  return on ? `<${tag}>${stripped}</${tag}>` : stripped;
};

export interface ApplyResult {
  patch: Partial<PitchSlide>;
  applied: number;
  skipped: string[];
}

/** Apply Claude's ops to a slide, checking every value. Never throws. */
export function applyOps(slide: PitchSlide, ops: EditOp[]): ApplyResult {
  const patch: Partial<PitchSlide> = {};
  const skipped: string[] = [];
  let applied = 0;
  const canvas = slide.layout === "canvas";
  let elements: SlideElement[] = [...(slide.elements ?? [])];
  let elementsChanged = false;

  const geo = (op: EditOp, cur?: { x: number; y: number; w: number; h: number }) => {
    const w = op.w != null ? clamp(op.w, 2, 100) : cur?.w ?? 40;
    const h = op.h != null ? clamp(op.h, 2, 100) : cur?.h ?? 12;
    const x = op.x != null ? clamp(op.x, -w + 2, 98) : cur?.x ?? 10;
    const y = op.y != null ? clamp(op.y, -h + 2, 98) : cur?.y ?? 40;
    return { x, y, w, h };
  };
  const find = (op: EditOp) => elements.findIndex((e) => e.id === op.elementId);

  for (const op of ops) {
    const skip = (why: string) => skipped.push(`${op.op}: ${why}`);
    switch (op.op) {
      case "set_title":
        if (!op.text?.trim()) { skip("no text"); break; }
        patch.title = plainText(op.text).slice(0, 160);
        applied++;
        break;
      case "set_notes":
        if (op.text == null) { skip("no text"); break; }
        patch.speakerNotes = plainText(op.text).slice(0, 2000);
        applied++;
        break;
      case "set_subtitle":
        if (canvas) { skip("canvas slide"); break; }
        patch.subtitle = plainText(op.text ?? "").slice(0, 300);
        applied++;
        break;
      case "set_bullets":
        if (canvas || !op.bullets) { skip(canvas ? "canvas slide" : "no bullets"); break; }
        patch.bullets = op.bullets.map((b) => plainText(b).slice(0, 200)).filter(Boolean).slice(0, 8);
        applied++;
        break;
      case "set_stats":
        if (canvas || !op.stats) { skip(canvas ? "canvas slide" : "no stats"); break; }
        patch.stats = op.stats.slice(0, 3).map((s) => ({
          label: plainText(s.label).slice(0, 32),
          value: plainText(s.value).slice(0, 16),
          delta: s.delta.trim() ? plainText(s.delta).slice(0, 32) : undefined,
        }));
        applied++;
        break;
      case "set_transition":
        if (!op.transition) { skip("no transition"); break; }
        if ((slide.transition ?? "none") === op.transition) { skip("already set"); break; }
        patch.transition = op.transition;
        applied++;
        break;
      case "set_background":
        if (!canvas || !op.fill || !HEX.test(op.fill)) { skip("needs a canvas slide and #RRGGBB"); break; }
        patch.background = op.fill;
        applied++;
        break;
      case "update_text": {
        const i = find(op);
        const el = elements[i];
        if (!canvas || i < 0 || el.type !== "text" || op.text == null) { skip("no such text box"); break; }
        elements[i] = { ...el, html: sanitizeRichText(op.text) };
        elementsChanged = true;
        applied++;
        break;
      }
      case "style_element": {
        const i = find(op);
        const el = elements[i];
        if (!canvas || i < 0) { skip("no such element"); break; }
        if (el.type === "text") {
          let next: TextElement = { ...el };
          if (op.fontSize != null) next.fontSize = clamp(Math.round(op.fontSize), 8, 160);
          if (op.fontFamily) next.fontFamily = op.fontFamily;
          if (op.color && HEX.test(op.color)) next.color = op.color;
          if (op.fill === "none") next.fill = undefined;
          else if (op.fill && HEX.test(op.fill)) next.fill = op.fill;
          if (op.align) next.align = op.align;
          if (op.bold != null) next = { ...next, html: toggleTag(next.html, "b", op.bold) };
          if (op.italic != null) next = { ...next, html: toggleTag(next.html, "i", op.italic) };
          if (op.underline != null) next = { ...next, html: toggleTag(next.html, "u", op.underline) };
          elements[i] = next;
        } else if (el.type === "shape") {
          elements[i] = {
            ...el,
            fill: op.fill && HEX.test(op.fill) ? op.fill : el.fill,
            stroke: op.color === "none" ? undefined : op.color && HEX.test(op.color) ? op.color : el.stroke,
          };
        } else {
          skip("images can't be restyled");
          break;
        }
        // Only count it when something really changed (e.g. a colour that isn't #RRGGBB is dropped),
        // so the deck never says "applied" for an edit that did nothing.
        if (JSON.stringify(elements[i]) === JSON.stringify(el)) { skip("nothing to restyle"); break; }
        elementsChanged = true;
        applied++;
        break;
      }
      case "move_element": {
        const i = find(op);
        if (!canvas || i < 0) { skip("no such element"); break; }
        elements[i] = { ...elements[i], ...geo(op, elements[i]) } as SlideElement;
        elementsChanged = true;
        applied++;
        break;
      }
      case "delete_element": {
        const i = find(op);
        if (!canvas || i < 0) { skip("no such element"); break; }
        elements = elements.filter((_, j) => j !== i);
        elementsChanged = true;
        applied++;
        break;
      }
      case "add_text": {
        if (!canvas || !op.text?.trim()) { skip(canvas ? "no text" : "canvas slide only"); break; }
        elements.push(
          makeText({
            ...geo(op),
            html: sanitizeRichText(op.text),
            fontSize: op.fontSize != null ? clamp(Math.round(op.fontSize), 8, 160) : 24,
            fontFamily: op.fontFamily ?? "sans",
            color: op.color && HEX.test(op.color) ? op.color : "#111827",
            align: op.align ?? "left",
            fill: op.fill && HEX.test(op.fill) ? op.fill : undefined,
          })
        );
        elementsChanged = true;
        applied++;
        break;
      }
      case "add_shape": {
        if (!canvas) { skip("canvas slide only"); break; }
        elements.push(
          makeShape(op.shape ?? "rect", {
            ...geo(op),
            fill: op.fill && HEX.test(op.fill) ? op.fill : "#EEF3FF",
            stroke: op.color && HEX.test(op.color) ? op.color : undefined,
          })
        );
        elementsChanged = true;
        applied++;
        break;
      }
    }
  }

  if (elementsChanged) {
    patch.elements = elements;
    if (patch.title === undefined) {
      const title = followTitle(slide, elements);
      if (title) patch.title = title;
    }
  }
  return { patch, applied, skipped };
}
