import { z } from "zod";

/**
 * One edit operation, as Claude returns it. Every field is always present; "" / -1 / 0 mean
 * "not used" (structured outputs allow only a few nullable fields per schema). `normalizeOp`
 * turns those into nulls, and `apply.ts` validates each value again before using it.
 */
export const RawEditOpSchema = z.object({
  op: z.enum([
    // Any slide
    "set_title",
    "set_notes",
    "set_transition",
    // Structured slides (layout cover / thesis / metrics-callout / image)
    "set_subtitle",
    "set_bullets",
    "set_stats",
    // Canvas slides (layout canvas)
    "update_text",
    "style_element",
    "move_element",
    "delete_element",
    "add_text",
    "add_shape",
    "set_background",
  ]),
  elementId: z.string().describe("Target element id for element ops, else empty."),
  text: z
    .string()
    .describe("New text, else empty. update_text/add_text may use <b> <i> <u> <br> <ul><li>; set_title/set_subtitle/set_notes plain text."),
  bullets: z.array(z.string()).describe("Full new bullet list for set_bullets, else []."),
  stats: z
    .array(z.object({ label: z.string(), value: z.string(), delta: z.string() }))
    .describe("Full new stats list (max 3) for set_stats, else []."),
  x: z.number().describe("Left edge, percent of slide width. -1 = unchanged."),
  y: z.number().describe("Top edge, percent of slide height. -1 = unchanged."),
  w: z.number().describe("Width, percent of slide width. -1 = unchanged."),
  h: z.number().describe("Height, percent of slide height. -1 = unchanged."),
  fontSize: z.number().describe("px on a 1280px-wide slide (body 20-28, headings 40-60). 0 = unchanged."),
  fontFamily: z.enum(["", "sans", "display", "serif", "mono"]).describe("Empty = unchanged."),
  color: z.string().describe("Text color (shapes: border) as #RRGGBB, 'none', or empty = unchanged."),
  fill: z.string().describe("Fill as #RRGGBB, 'none' to clear, or empty = unchanged. Slide color for set_background."),
  align: z.enum(["", "left", "center", "right"]),
  bold: z.enum(["", "on", "off"]).describe("Whole-box bold. Empty = unchanged."),
  italic: z.enum(["", "on", "off"]),
  underline: z.enum(["", "on", "off"]),
  shape: z.enum(["", "rect", "ellipse"]),
  transition: z
    .enum(["", "none", "fade", "push", "zoom", "wipe", "flip"])
    .describe("For set_transition: how the slide animates in. 'none' removes it. Empty = unchanged."),
});

export const SlideEditSchema = z.object({
  understood: z.boolean().describe("False if the request isn't a slide edit or can't be done."),
  needsCanvas: z
    .boolean()
    .describe("True only for a non-canvas slide when the request needs styling/positioning its fields can't express. Return no ops then."),
  summary: z.string().describe("What changed, under 12 words, past tense. Or why nothing changed."),
  ops: z.array(RawEditOpSchema),
});

export type RawEditOp = z.infer<typeof RawEditOpSchema>;
export type SlideEdit = z.infer<typeof SlideEditSchema>;

/** An op with "not used" values as null. */
export interface EditOp {
  op: RawEditOp["op"];
  elementId: string | null;
  text: string | null;
  bullets: string[] | null;
  stats: RawEditOp["stats"] | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  fontSize: number | null;
  fontFamily: Exclude<RawEditOp["fontFamily"], ""> | null;
  color: string | null;
  fill: string | null;
  align: Exclude<RawEditOp["align"], ""> | null;
  bold: boolean | null;
  italic: boolean | null;
  underline: boolean | null;
  shape: Exclude<RawEditOp["shape"], ""> | null;
  transition: Exclude<RawEditOp["transition"], ""> | null;
}

const num = (n: number) => (Number.isFinite(n) && n >= 0 ? n : null);
const flag = (v: "" | "on" | "off") => (v === "" ? null : v === "on");

export function normalizeOp(o: RawEditOp): EditOp {
  const keepEmptyText = o.op === "set_notes" || o.op === "set_subtitle";
  return {
    op: o.op,
    elementId: o.elementId || null,
    text: o.text || (keepEmptyText ? "" : null),
    bullets: o.op === "set_bullets" ? o.bullets : null,
    stats: o.op === "set_stats" ? o.stats : null,
    x: num(o.x),
    y: num(o.y),
    w: num(o.w) || null,
    h: num(o.h) || null,
    fontSize: o.fontSize > 0 ? o.fontSize : null,
    fontFamily: o.fontFamily || null,
    color: o.color || null,
    fill: o.fill || null,
    align: o.align || null,
    bold: flag(o.bold),
    italic: flag(o.italic),
    underline: flag(o.underline),
    shape: o.shape || null,
    transition: o.transition || null,
  };
}
