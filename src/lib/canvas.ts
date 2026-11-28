import type {
  CanvasFont,
  ImageElement,
  PitchSlide,
  ShapeElement,
  SlideElement,
  TextElement,
} from "@/lib/pitch-data";

/** Reference width font sizes are measured against. */
export const CANVAS_BASE_WIDTH = 1280;

export const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72, 96];

export const FONT_STACKS: Record<CanvasFont, string> = {
  sans: '"IBM Plex Sans", system-ui, sans-serif',
  display: '"Space Grotesk", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

export const FONT_LABELS: Record<CanvasFont, string> = {
  sans: "Plex Sans",
  display: "Space Grotesk",
  serif: "Serif",
  mono: "Mono",
};

export const SWATCHES = [
  "#111827",
  "#525866",
  "#FFFFFF",
  "#0047FF",
  "#DC2626",
  "#EA580C",
  "#CA8A04",
  "#16A34A",
  "#7C3AED",
  "#DB2777",
];

let seq = 0;
export const newElementId = () => `el-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Font size in CSS that scales with the slide: px on a 1280px slide, as container units. */
export const scaledPx = (px: number) => `calc(${px} * 100cqw / ${CANVAS_BASE_WIDTH})`;

// ---------- rich text sanitizing ----------

const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "BR", "DIV", "P", "SPAN", "UL", "OL", "LI"]);

/**
 * Keep only basic formatting tags and no attributes, so text pasted from the web or loaded
 * from an imported deck can't run scripts or restyle the page. Browser only.
 */
export function sanitizeRichText(html: string): string {
  if (typeof window === "undefined") return escapeHtml(html.replace(/<[^>]*>/g, ""));
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  if (!root) return "";
  const clean = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? "");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as Element;
    const inner = Array.from(el.childNodes).map(clean).join("");
    const tag = el.tagName;
    if (!ALLOWED_TAGS.has(tag)) return inner;
    if (tag === "BR") return "<br>";
    // execCommand may emit <span style="font-weight: bold"> etc.; map those to tags.
    if (tag === "SPAN") {
      const style = (el.getAttribute("style") ?? "").toLowerCase();
      let out = inner;
      if (/font-weight:\s*(bold|[6-9]00)/.test(style)) out = `<b>${out}</b>`;
      if (/font-style:\s*italic/.test(style)) out = `<i>${out}</i>`;
      if (/text-decoration[^;]*underline/.test(style)) out = `<u>${out}</u>`;
      return out;
    }
    const t = tag.toLowerCase();
    return `<${t}>${inner}</${t}>`;
  };
  return Array.from(root.childNodes).map(clean).join("");
}

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export const plainText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(div|p|li)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

// ---------- element factories ----------

export function makeText(partial: Partial<TextElement> = {}): TextElement {
  return {
    id: newElementId(),
    type: "text",
    x: 10,
    y: 40,
    w: 40,
    h: 12,
    html: "Click to edit text",
    fontSize: 24,
    fontFamily: "sans",
    color: "#111827",
    align: "left",
    verticalAlign: "top",
    ...partial,
  };
}

export function makeShape(shape: ShapeElement["shape"], partial: Partial<ShapeElement> = {}): ShapeElement {
  return {
    id: newElementId(),
    type: "shape",
    shape,
    x: 35,
    y: 30,
    w: 30,
    h: 40,
    fill: "#EEF3FF",
    stroke: "#0047FF",
    ...partial,
  };
}

/** Image element sized to keep its aspect ratio, centered on (cx, cy) in slide percent. */
export function makeImage(
  src: string,
  alt: string,
  naturalW: number,
  naturalH: number,
  cx = 50,
  cy = 50
): ImageElement {
  // Slide is 16:9. Fit inside 50% of the slide width or 60% of its height.
  const aspect = naturalW / Math.max(1, naturalH); // w/h in pixels
  let w = 50;
  let h = (w / aspect) * (16 / 9);
  if (h > 60) {
    h = 60;
    w = (h * aspect) / (16 / 9);
  }
  return {
    id: newElementId(),
    type: "image",
    src,
    alt,
    fit: "contain",
    x: clamp(cx - w / 2, 0, 100 - w),
    y: clamp(cy - h / 2, 0, 100 - h),
    w,
    h,
  };
}

/** Title + body, like a new Google Slides slide. */
export function defaultCanvasElements(title = "Click to add title"): SlideElement[] {
  return [
    makeText({
      x: 6,
      y: 8,
      w: 88,
      h: 16,
      html: escapeHtml(title),
      fontSize: 44,
      fontFamily: "display",
      verticalAlign: "middle",
    }),
    makeText({ x: 6, y: 30, w: 88, h: 60, html: "Click to add text", fontSize: 24 }),
  ];
}

/** Turn a structured slide (title, subtitle, bullets, stats, image) into editable elements. */
export function elementsFromSlide(slide: PitchSlide): SlideElement[] {
  if (slide.elements && slide.elements.length > 0) return slide.elements;
  const els: SlideElement[] = [];
  const cover = slide.layout === "cover";
  els.push(
    makeText({
      x: 6,
      y: cover ? 30 : 7,
      w: 88,
      h: cover ? 20 : 15,
      html: escapeHtml(slide.title || "Untitled slide"),
      fontSize: cover ? 56 : 40,
      fontFamily: "display",
      verticalAlign: cover ? "bottom" : "middle",
    })
  );
  if (slide.subtitle) {
    els.push(
      makeText({
        x: 6,
        y: cover ? 52 : 23,
        w: 88,
        h: 9,
        html: escapeHtml(slide.subtitle),
        fontSize: 22,
        color: "#525866",
      })
    );
  }
  const hasStats = (slide.stats?.length ?? 0) > 0;
  const top = slide.subtitle ? 35 : 27;
  if (slide.layout === "image" && slide.imageUrl) {
    els.push({ ...makeImage(slide.imageUrl, slide.title, 16, 9, 50, 64), w: 60, h: 56, x: 20, y: 36 });
  }
  const bullets = slide.bullets.filter((b) => b.trim());
  if (bullets.length > 0 && slide.layout !== "image") {
    els.push(
      makeText({
        x: 6,
        y: top,
        w: hasStats ? 50 : 88,
        h: 100 - top - 8,
        html: `<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul>`,
        fontSize: 22,
      })
    );
  }
  if (hasStats) {
    const stats = slide.stats!.slice(0, 3);
    const boxH = Math.min(18, (100 - top - 8 - (stats.length - 1) * 3) / stats.length);
    stats.forEach((st, i) => {
      const y = top + i * (boxH + 3);
      els.push(makeShape("rect", { x: 60, y, w: 34, h: boxH, fill: "#F1F3F7", stroke: undefined }));
      // Separate boxes so the number can be big while the label stays small.
      els.push(makeText({ x: 62, y: y + 1, w: 30, h: boxH * 0.28, html: escapeHtml(st.label), fontSize: 13, color: "#525866" }));
      els.push(
        makeText({
          x: 62,
          y: y + boxH * 0.3,
          w: 30,
          h: boxH * 0.42,
          html: `<b>${escapeHtml(st.value)}</b>`,
          fontSize: 34,
          fontFamily: "display",
          verticalAlign: "middle",
        })
      );
      if (st.delta) {
        els.push(
          makeText({ x: 62, y: y + boxH * 0.72, w: 30, h: boxH * 0.26, html: escapeHtml(st.delta), fontSize: 13, color: "#0047FF" })
        );
      }
    });
  }
  return els;
}

// ---------- images ----------

const MAX_IMAGE_EDGE = 1600;

/**
 * Read an image file into a data URL, shrinking it so decks stay small enough for browser
 * storage (about 5 MB in total). Returns natural size for layout.
 */
export async function readImageFile(file: File): Promise<{ src: string; width: number; height: number }> {
  const original = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  const img = await loadImage(original);
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  // SVGs and GIFs keep their original bytes (vectors / animation).
  if (file.type === "image/svg+xml" || file.type === "image/gif" || (scale === 1 && file.size < 400_000)) {
    return { src: original, width: img.naturalWidth || 800, height: img.naturalHeight || 600 };
  }
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return { src: canvas.toDataURL("image/webp", 0.85), width: w, height: h };
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read this image."));
    img.src = src;
  });
}

/** Only allow image sources that can't run code. */
export const safeImageSrc = (src: string) =>
  /^(data:image\/|blob:|https?:\/\/|\/)/i.test(src) ? src : "";

/**
 * Keep a canvas slide's title (used by voice commands and the slide list) in step with its
 * first text box, as long as the title was following that text (or was empty/placeholder).
 * Returns the new title, or null if it shouldn't change.
 */
export function followTitle(
  slide: Pick<PitchSlide, "title" | "elements">,
  nextElements: SlideElement[]
): string | null {
  const firstText = (els?: SlideElement[]) => els?.find((e): e is TextElement => e.type === "text");
  const before = firstText(slide.elements);
  const after = firstText(nextElements);
  const oldText = before ? plainText(before.html) : "";
  const newText = after ? plainText(after.html) : "";
  const follows =
    !slide.title.trim() || /^untitled slide$/i.test(slide.title.trim()) || slide.title === oldText;
  if (!newText || /^click to (add|edit)/i.test(newText) || !follows || newText === slide.title) return null;
  return newText.slice(0, 120);
}
