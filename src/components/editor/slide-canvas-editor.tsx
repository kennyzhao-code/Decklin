"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  BringToFront,
  Circle,
  Copy,
  Image as ImageIcon,
  Italic,
  List,
  Minus,
  Plus,
  Redo2,
  SendToBack,
  Square,
  Trash2,
  Type,
  Underline,
  Undo2,
  AlignVerticalJustifyCenter,
} from "lucide-react";
import type {
  CanvasFont,
  PitchSlide,
  SlideElement,
  TextElement,
} from "@/lib/pitch-data";
import {
  FONT_LABELS,
  FONT_SIZES,
  SWATCHES,
  clamp,
  makeImage,
  makeShape,
  makeText,
  newElementId,
  readImageFile,
  sanitizeRichText,
  escapeHtml,
} from "@/lib/canvas";
import { ElementContent, RICH_TEXT_CLASSES, boxStyle, textBoxStyle } from "@/components/stage/canvas-slide";

type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const MIN_SIZE = 2;
const SNAP = 1; // percent
const HISTORY_LIMIT = 100;

interface Drag {
  mode: "move" | "resize";
  id: string;
  handle?: Handle;
  startX: number;
  startY: number;
  orig: SlideElement;
  /** Element list before the drag, for undo. */
  before: SlideElement[];
  /** Latest geometry while dragging. */
  live: Pick<SlideElement, "x" | "y" | "w" | "h">;
  moved: boolean;
  wasSelected: boolean;
}

interface SlideCanvasEditorProps {
  slide: PitchSlide;
  onChange: (patch: Pick<PitchSlide, "elements"> | Pick<PitchSlide, "background">) => void;
}

/**
 * Google Slides-style editor for one canvas slide: click to select, drag to move, handles to
 * resize, double-click (or click a selected box) to type, drop or paste images, Cmd/Ctrl+Z.
 */
export function SlideCanvasEditor({ slide, onChange }: SlideCanvasEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [elements, setElements] = useState<SlideElement[]>(slide.elements ?? []);
  const [selectedId, setSelectedIdState] = useState<string | null>(null);
  // Mirrors selectedId synchronously: a fast second click can arrive before React re-renders.
  const selectedRef = useRef<string | null>(null);
  const setSelectedId = (id: string | null) => {
    selectedRef.current = id;
    setSelectedIdState(id);
  };
  const lastDown = useRef<{ id: string; t: number }>({ id: "", t: 0 });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });
  const [dropActive, setDropActive] = useState(false);
  const [formatState, setFormatState] = useState({ bold: false, italic: false, underline: false });
  const [error, setError] = useState<string | null>(null);

  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const past = useRef<SlideElement[][]>([]);
  const future = useRef<SlideElement[][]>([]);
  const drag = useRef<Drag | null>(null);
  const clipboard = useRef<SlideElement | null>(null);
  const pendingCommand = useRef<string | null>(null);
  const [, forceRender] = useState(0);

  // New slide selected: load it and start a fresh history.
  useEffect(() => {
    setElements(slide.elements ?? []);
    setSelectedId(null);
    setEditingId(null);
    past.current = [];
    future.current = [];
    forceRender((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id]);

  /** Save a new element list: local state, undo history, and the deck. */
  const commit = useCallback(
    (next: SlideElement[], before: SlideElement[] = elementsRef.current) => {
      past.current = [...past.current.slice(-HISTORY_LIMIT + 1), before];
      future.current = [];
      setElements(next);
      elementsRef.current = next;
      onChange({ elements: next });
      forceRender((n) => n + 1);
    },
    [onChange]
  );

  const update = (id: string, patch: Partial<SlideElement>) =>
    commit(elementsRef.current.map((e) => (e.id === id ? ({ ...e, ...patch } as SlideElement) : e)));

  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(elementsRef.current);
    setElements(prev);
    elementsRef.current = prev;
    onChange({ elements: prev });
    setEditingId(null);
    if (selectedId && !prev.some((e) => e.id === selectedId)) setSelectedId(null);
    forceRender((n) => n + 1);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(elementsRef.current);
    setElements(next);
    elementsRef.current = next;
    onChange({ elements: next });
    setEditingId(null);
    forceRender((n) => n + 1);
  };

  const selected = elements.find((e) => e.id === selectedId) ?? null;

  // ---------- geometry ----------

  const toPercent = (clientX: number, clientY: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 };
  };

  const snapMove = (x: number, y: number, w: number, h: number) => {
    let v = false;
    let hz = false;
    if (Math.abs(x + w / 2 - 50) < SNAP) {
      x = 50 - w / 2;
      v = true;
    }
    if (Math.abs(y + h / 2 - 50) < SNAP) {
      y = 50 - h / 2;
      hz = true;
    }
    if (Math.abs(x) < SNAP) x = 0;
    if (Math.abs(x + w - 100) < SNAP) x = 100 - w;
    if (Math.abs(y) < SNAP) y = 0;
    if (Math.abs(y + h - 100) < SNAP) y = 100 - h;
    return { x, y, v, hz };
  };

  const onPointerMove = useCallback((e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toPercent(e.clientX, e.clientY);
    const dx = p.x - d.startX;
    const dy = p.y - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 0.4) return;
    d.moved = true;
    const o = d.orig;
    let { x, y, w, h } = o;

    if (d.mode === "move") {
      x = clamp(o.x + dx, -o.w + MIN_SIZE, 100 - MIN_SIZE);
      y = clamp(o.y + dy, -o.h + MIN_SIZE, 100 - MIN_SIZE);
      if (!e.altKey) {
        const s = snapMove(x, y, w, h);
        x = s.x;
        y = s.y;
        setGuides({ v: s.v, h: s.hz });
      }
    } else {
      const hd = d.handle!;
      if (hd.includes("e")) w = Math.max(MIN_SIZE, o.w + dx);
      if (hd.includes("s")) h = Math.max(MIN_SIZE, o.h + dy);
      if (hd.includes("w")) {
        w = Math.max(MIN_SIZE, o.w - dx);
        x = o.x + o.w - w;
      }
      if (hd.includes("n")) {
        h = Math.max(MIN_SIZE, o.h - dy);
        y = o.y + o.h - h;
      }
      // Corner handles keep an image's shape unless Shift is held.
      const corner = hd.length === 2;
      if (corner && o.type === "image" && !e.shiftKey) {
        const ratio = o.w / o.h;
        if (Math.abs(dx) > Math.abs(dy)) {
          h = w / ratio;
        } else {
          w = h * ratio;
        }
        if (hd.includes("w")) x = o.x + o.w - w;
        if (hd.includes("n")) y = o.y + o.h - h;
      }
    }
    d.live = { x, y, w, h };
    setElements(d.before.map((el) => (el.id === d.id ? ({ ...el, x, y, w, h } as SlideElement) : el)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerUp = useCallback(
    (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      setGuides({ v: false, h: false });
      if (!d) return;
      if (d.moved) {
        commit(
          d.before.map((el) => (el.id === d.id ? ({ ...el, ...d.live } as SlideElement) : el)),
          d.before
        );
      } else if (d.wasSelected && d.orig.type === "text" && d.mode === "move") {
        // Click on an already-selected text box: start typing where clicked, like Slides.
        startEditing(d.orig.id, { x: e.clientX, y: e.clientY });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit, onPointerMove]
  );

  const beginDrag = (e: React.PointerEvent, el: SlideElement, mode: Drag["mode"], handle?: Handle) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    // Double-click on text: start typing. Detected here because preventDefault above stops the
    // browser's own dblclick in some cases.
    const now = performance.now();
    const isDouble = mode === "move" && lastDown.current.id === el.id && now - lastDown.current.t < 400;
    lastDown.current = { id: el.id, t: isDouble ? 0 : now };
    if (isDouble && el.type === "text") {
      startEditing(el.id, { x: e.clientX, y: e.clientY });
      return;
    }
    rootRef.current?.focus({ preventScroll: true });
    const p = toPercent(e.clientX, e.clientY);
    drag.current = {
      mode,
      id: el.id,
      handle,
      startX: p.x,
      startY: p.y,
      orig: el,
      before: elementsRef.current,
      live: { x: el.x, y: el.y, w: el.w, h: el.h },
      moved: false,
      wasSelected: selectedRef.current === el.id,
    };
    if (editingId && editingId !== el.id) finishEditing();
    setSelectedId(el.id);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  // ---------- text editing ----------

  const editableRef = useRef<HTMLDivElement>(null);
  const caretPoint = useRef<{ x: number; y: number } | null>(null);

  const startEditing = (id: string, at?: { x: number; y: number }) => {
    caretPoint.current = at ?? null;
    setSelectedId(id);
    setEditingId(id);
  };

  const finishEditing = useCallback(() => {
    const node = editableRef.current;
    const id = editingId;
    setEditingId(null);
    if (!node || !id) return;
    const html = sanitizeRichText(node.innerHTML);
    const el = elementsRef.current.find((x) => x.id === id);
    if (el && el.type === "text" && el.html !== html) {
      commit(elementsRef.current.map((x) => (x.id === id ? { ...x, html } : x)));
    }
  }, [editingId, commit]);

  // Mount the editable box: fill it, focus it, put the caret where the user clicked.
  useLayoutEffect(() => {
    const node = editableRef.current;
    const el = elementsRef.current.find((x) => x.id === editingId);
    if (!node || !el || el.type !== "text") return;
    node.innerHTML = sanitizeRichText(el.html);
    node.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    const pt = caretPoint.current;
    const fromPoint =
      pt && (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(pt.x, pt.y);
    if (pendingCommand.current || /^click to (edit|add)/i.test(node.textContent ?? "")) {
      range.selectNodeContents(node); // whole-box format, or placeholder text that typing replaces
    } else if (fromPoint && node.contains(fromPoint.startContainer)) {
      range.setStart(fromPoint.startContainer, fromPoint.startOffset);
      range.collapse(true);
    } else {
      range.selectNodeContents(node);
      range.collapse(false);
    }
    sel?.removeAllRanges();
    sel?.addRange(range);
    if (pendingCommand.current) {
      document.execCommand(pendingCommand.current);
      pendingCommand.current = null;
      finishEditing();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId]);

  // Track bold/italic/underline at the caret for the toolbar.
  useEffect(() => {
    if (!editingId) return;
    const onSel = () =>
      setFormatState({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
      });
    document.addEventListener("selectionchange", onSel);
    onSel();
    return () => document.removeEventListener("selectionchange", onSel);
  }, [editingId]);

  /** Grow the box when typed text overflows it, like Slides' autofit. */
  const autoGrow = () => {
    const node = editableRef.current;
    const canvas = canvasRef.current;
    if (!node || !canvas || !editingId) return;
    const overflow = node.scrollHeight - node.clientHeight;
    if (overflow <= 1) return;
    const extra = (overflow / canvas.clientHeight) * 100;
    setElements((els) =>
      els.map((x) => (x.id === editingId ? ({ ...x, h: Math.min(100 - x.y, x.h + extra) } as SlideElement) : x))
    );
  };

  /** Bold/italic/underline/list: on the selected words while typing, else on the whole box. */
  const formatCommand = (cmd: "bold" | "italic" | "underline" | "insertUnorderedList") => {
    if (editingId) {
      document.execCommand(cmd);
      autoGrow();
      return;
    }
    if (selected?.type === "text") {
      pendingCommand.current = cmd;
      startEditing(selected.id);
    }
  };

  // ---------- inserting ----------

  const insert = (el: SlideElement) => {
    commit([...elementsRef.current, el]);
    setSelectedId(el.id);
    rootRef.current?.focus({ preventScroll: true }); // so Delete, arrows and Ctrl+D act on it
    return el;
  };

  const addText = () => {
    const el = insert(makeText({ x: 25, y: 40, w: 50, h: 12, html: "Click to edit text", align: "center", verticalAlign: "middle" }));
    startEditing(el.id);
  };

  const addImages = async (files: File[], at?: { x: number; y: number }) => {
    setError(null);
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) {
      setError("Only image files can be dropped onto a slide.");
      return;
    }
    let next = elementsRef.current;
    let last: SlideElement | null = null;
    for (let i = 0; i < images.length; i++) {
      const file = images[i];
      try {
        const { src, width, height } = await readImageFile(file);
        const cx = (at?.x ?? 50) + i * 3;
        const cy = (at?.y ?? 50) + i * 3;
        last = makeImage(src, file.name.replace(/\.[^.]+$/, ""), width, height, cx, cy);
        next = [...next, last];
      } catch {
        setError(`${file.name} could not be read as an image.`);
      }
    }
    if (last) {
      commit(next);
      setSelectedId(last.id);
      rootRef.current?.focus({ preventScroll: true });
    }
  };

  const duplicate = (el: SlideElement) => {
    const copy = { ...el, id: newElementId(), x: Math.min(el.x + 3, 100 - el.w), y: Math.min(el.y + 3, 100 - el.h) };
    insert(copy as SlideElement);
  };

  const remove = (id: string) => {
    commit(elementsRef.current.filter((e) => e.id !== id));
    setSelectedId(null);
    setEditingId(null);
  };

  const reorder = (id: string, dir: "forward" | "backward" | "front" | "back") => {
    const els = [...elementsRef.current];
    const i = els.findIndex((e) => e.id === id);
    if (i < 0) return;
    const [el] = els.splice(i, 1);
    const target =
      dir === "front" ? els.length : dir === "back" ? 0 : dir === "forward" ? Math.min(els.length, i + 1) : Math.max(0, i - 1);
    els.splice(target, 0, el);
    commit(els);
  };

  // ---------- keyboard & clipboard ----------

  const editorHasFocus = () => {
    const a = document.activeElement;
    return !!a && !!rootRef.current?.contains(a);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!editorHasFocus() || editingId) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (!selected) return;
      if (key === "delete" || key === "backspace") {
        e.preventDefault();
        remove(selected.id);
      } else if (mod && key === "d") {
        e.preventDefault();
        duplicate(selected);
      } else if (mod && key === "c") {
        clipboard.current = selected;
      } else if (key === "enter" && selected.type === "text") {
        e.preventDefault();
        startEditing(selected.id);
      } else if (key === "escape") {
        setSelectedId(null);
      } else if (key.startsWith("arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 0.5;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        update(selected.id, { x: selected.x + dx, y: selected.y + dy });
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!editorHasFocus() || editingId) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length > 0) {
        e.preventDefault();
        void addImages(files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain");
      if (text?.trim()) {
        e.preventDefault();
        insert(makeText({ x: 20, y: 40, w: 60, h: 14, html: escapeHtml(text.trim()).replace(/\n/g, "<br>") }));
        return;
      }
      if (clipboard.current) {
        e.preventDefault();
        duplicate(clipboard.current);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  // ---------- toolbar helpers ----------

  const text = selected?.type === "text" ? selected : null;
  const setText = (patch: Partial<TextElement>) => text && update(text.id, patch);
  const sizeStep = (dir: 1 | -1) => {
    if (!text) return;
    const i = FONT_SIZES.findIndex((s) => s >= text.fontSize);
    const idx = i === -1 ? FONT_SIZES.length - 1 : i;
    const next = dir > 0 ? FONT_SIZES[Math.min(FONT_SIZES.length - 1, FONT_SIZES[idx] > text.fontSize ? idx : idx + 1)] : FONT_SIZES[Math.max(0, idx - 1)];
    setText({ fontSize: next });
  };

  const keepFocus = (e: React.MouseEvent) => e.preventDefault(); // don't steal the text selection

  return (
    <div ref={rootRef} tabIndex={-1} className="space-y-3 outline-none">
      {/* Toolbar */}
      <div
        // Fixed height (two rows) so the slide doesn't jump when the toolbar changes with the selection.
        className="flex min-h-[84px] flex-wrap content-start items-center gap-1 rounded-md border border-rule bg-white px-2 py-1.5"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("select,input")) return;
          keepFocus(e);
        }}
      >
        <ToolButton label="Undo (Ctrl+Z)" onClick={undo} disabled={past.current.length === 0}>
          <Undo2 className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={future.current.length === 0}>
          <Redo2 className="h-4 w-4" />
        </ToolButton>
        <Divider />
        <ToolButton label="Text box" onClick={addText}>
          <Type className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Image" onClick={() => fileRef.current?.click()}>
          <ImageIcon className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Rectangle" onClick={() => insert(makeShape("rect"))}>
          <Square className="h-4 w-4" />
        </ToolButton>
        <ToolButton label="Ellipse" onClick={() => insert(makeShape("ellipse"))}>
          <Circle className="h-4 w-4" />
        </ToolButton>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void addImages(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        {text && (
          <>
            <Divider />
            <select
              aria-label="Font"
              value={text.fontFamily}
              onChange={(e) => setText({ fontFamily: e.target.value as CanvasFont })}
              className="h-8 rounded-md border border-rule bg-white px-2 font-sans text-xs text-ink focus:border-cobalt focus:outline-none"
            >
              {(Object.keys(FONT_LABELS) as CanvasFont[]).map((f) => (
                <option key={f} value={f}>
                  {FONT_LABELS[f]}
                </option>
              ))}
            </select>
            <ToolButton label="Smaller text" onClick={() => sizeStep(-1)}>
              <Minus className="h-3.5 w-3.5" />
            </ToolButton>
            <input
              aria-label="Font size"
              type="number"
              min={6}
              max={200}
              value={text.fontSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= 6 && v <= 200) setText({ fontSize: v });
              }}
              list="canvas-font-sizes"
              className="h-8 w-14 rounded-md border border-rule bg-white px-1.5 text-center font-sans text-xs text-ink focus:border-cobalt focus:outline-none"
            />
            <datalist id="canvas-font-sizes">
              {FONT_SIZES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <ToolButton label="Bigger text" onClick={() => sizeStep(1)}>
              <Plus className="h-3.5 w-3.5" />
            </ToolButton>
            <Divider />
            <ToolButton label="Bold (Ctrl+B)" active={editingId ? formatState.bold : false} onClick={() => formatCommand("bold")}>
              <Bold className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Italic (Ctrl+I)" active={editingId ? formatState.italic : false} onClick={() => formatCommand("italic")}>
              <Italic className="h-4 w-4" />
            </ToolButton>
            <ToolButton
              label="Underline (Ctrl+U)"
              active={editingId ? formatState.underline : false}
              onClick={() => formatCommand("underline")}
            >
              <Underline className="h-4 w-4" />
            </ToolButton>
            <ColorPicker label="Text color" value={text.color} onChange={(c) => setText({ color: c })} glyph="A" />
            <ColorPicker
              label="Box fill"
              value={text.fill ?? "transparent"}
              allowNone
              onChange={(c) => setText({ fill: c === "transparent" ? undefined : c })}
              glyph="■"
            />
            <Divider />
            <ToolButton label="Align left" active={text.align === "left"} onClick={() => setText({ align: "left" })}>
              <AlignLeft className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Align center" active={text.align === "center"} onClick={() => setText({ align: "center" })}>
              <AlignCenter className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Align right" active={text.align === "right"} onClick={() => setText({ align: "right" })}>
              <AlignRight className="h-4 w-4" />
            </ToolButton>
            <ToolButton
              label="Vertical alignment"
              onClick={() =>
                setText({
                  verticalAlign: text.verticalAlign === "top" ? "middle" : text.verticalAlign === "middle" ? "bottom" : "top",
                })
              }
            >
              <AlignVerticalJustifyCenter className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Bulleted list" onClick={() => formatCommand("insertUnorderedList")}>
              <List className="h-4 w-4" />
            </ToolButton>
          </>
        )}

        {selected?.type === "shape" && (
          <>
            <Divider />
            <ColorPicker label="Fill" value={selected.fill} allowNone onChange={(c) => update(selected.id, { fill: c })} glyph="■" />
            <ColorPicker
              label="Border"
              value={selected.stroke ?? "transparent"}
              allowNone
              onChange={(c) => update(selected.id, { stroke: c === "transparent" ? undefined : c })}
              glyph="□"
            />
          </>
        )}

        {selected?.type === "image" && (
          <>
            <Divider />
            <button
              type="button"
              onClick={() => update(selected.id, { fit: selected.fit === "contain" ? "cover" : "contain" })}
              className="h-8 rounded-md px-2 font-sans text-xs text-ink hover:bg-paper-subtle"
            >
              {selected.fit === "contain" ? "Fit: whole image" : "Fit: fill box"}
            </button>
          </>
        )}

        {selected ? (
          <>
            <Divider />
            <ToolButton label="Bring forward" onClick={() => reorder(selected.id, "forward")}>
              <ArrowUpToLine className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Send backward" onClick={() => reorder(selected.id, "backward")}>
              <ArrowDownToLine className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Bring to front" onClick={() => reorder(selected.id, "front")}>
              <BringToFront className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Send to back" onClick={() => reorder(selected.id, "back")}>
              <SendToBack className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Duplicate (Ctrl+D)" onClick={() => duplicate(selected)}>
              <Copy className="h-4 w-4" />
            </ToolButton>
            <ToolButton label="Delete (Del)" onClick={() => remove(selected.id)}>
              <Trash2 className="h-4 w-4" />
            </ToolButton>
          </>
        ) : (
          <>
            <Divider />
            <ColorPicker
              label="Slide background"
              value={slide.background ?? "#FFFFFF"}
              onChange={(c) => onChange({ background: c })}
              glyph="Bg"
            />
          </>
        )}
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className={`relative aspect-video w-full select-none overflow-hidden rounded-md border [container-type:inline-size] ${
          dropActive ? "border-cobalt ring-2 ring-cobalt/30" : "border-rule"
        }`}
        style={{ background: slide.background ?? "#FFFFFF" }}
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          rootRef.current?.focus({ preventScroll: true });
          if (editingId) finishEditing();
          setSelectedId(null);
        }}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setDropActive(true);
          }
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDropActive(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length) void addImages(files, toPercent(e.clientX, e.clientY));
        }}
      >
        {elements.map((el) => {
          const isSel = el.id === selectedId;
          const isEditing = el.id === editingId && el.type === "text";
          return (
            <div
              key={el.id}
              style={boxStyle(el)}
              className={isEditing ? "cursor-text" : "cursor-move"}
              onPointerDown={(e) => !isEditing && beginDrag(e, el, "move")}
              // Keep the browser from moving focus off a text box we just started editing.
              onMouseDown={(e) => !isEditing && e.preventDefault()}
            >
              {isEditing ? (
                <div
                  ref={editableRef}
                  contentEditable
                  suppressContentEditableWarning
                  className={`flex h-full w-full flex-col overflow-hidden outline-none select-text ${RICH_TEXT_CLASSES}`}
                  style={textBoxStyle(el as TextElement)}
                  onInput={autoGrow}
                  onBlur={finishEditing}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      finishEditing();
                      rootRef.current?.focus({ preventScroll: true });
                    }
                  }}
                  onPaste={(e) => {
                    // Paste as plain text so web styles don't come along.
                    e.preventDefault();
                    document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
                  }}
                />
              ) : (
                <ElementContent el={el} />
              )}
              {el.type === "text" && !isSel && (
                <div className="pointer-events-none absolute inset-0 border border-dashed border-transparent hover:border-ink/20" />
              )}
            </div>
          );
        })}

        {/* Selection outline on its own top layer, so handles stay reachable over other boxes. */}
        {selected && (
          <div style={boxStyle(selected)} className="pointer-events-none border-2 border-cobalt">
            {selected.id !== editingId &&
              HANDLES.map((hd) => (
                <span
                  key={hd}
                  onPointerDown={(e) => beginDrag(e, selected, "resize", hd)}
                  className="pointer-events-auto absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cobalt bg-white"
                  style={{
                    left: hd.includes("w") ? "0%" : hd.includes("e") ? "100%" : "50%",
                    top: hd.includes("n") ? "0%" : hd.includes("s") ? "100%" : "50%",
                    cursor: `${hd}-resize`,
                  }}
                />
              ))}
          </div>
        )}

        {guides.v && <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#DB2777]" />}
        {guides.h && <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#DB2777]" />}

        {elements.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-sans text-sm text-ink-subtle">
            Empty slide. Add a text box, or drop an image here.
          </div>
        )}
        {dropActive && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-cobalt-soft/60 font-sans text-sm font-medium text-cobalt">
            Drop image to add it
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-xs text-ink-muted">
        <span>
          Double-click text to edit · Drag to move · Drop or paste images · Ctrl/Cmd+Z to undo · Alt while dragging
          to skip snapping
        </span>
        {error && <span className="text-destructive">{error}</span>}
      </div>
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-paper-subtle disabled:opacity-30 ${
        active ? "bg-cobalt-soft text-cobalt" : ""
      }`}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-rule" />;

function ColorPicker({
  label,
  value,
  onChange,
  glyph,
  allowNone,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
  glyph: string;
  allowNone?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={label}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 min-w-8 flex-col items-center justify-center rounded-md px-1.5 font-sans text-xs font-semibold text-ink hover:bg-paper-subtle"
      >
        <span>{glyph}</span>
        <span
          className="mt-0.5 h-1 w-5 rounded-sm border border-rule"
          style={{ background: value === "transparent" ? "repeating-linear-gradient(45deg,#ddd 0 2px,#fff 2px 4px)" : value }}
        />
      </button>
      {open && (
        <div className="absolute left-0 top-9 z-20 w-44 rounded-md border border-rule bg-white p-2 shadow-sm">
          <div className="grid grid-cols-5 gap-1.5">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className={`h-6 w-6 rounded-sm border ${value === c ? "border-cobalt ring-2 ring-cobalt/40" : "border-rule"}`}
                style={{ background: c }}
              />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="color"
              aria-label={`${label}: custom`}
              value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
              onChange={(e) => onChange(e.target.value)}
              className="h-7 w-10 cursor-pointer rounded border border-rule bg-white"
            />
            {allowNone && (
              <button
                type="button"
                onClick={() => {
                  onChange("transparent");
                  setOpen(false);
                }}
                className="font-sans text-xs text-ink-muted hover:text-ink"
              >
                None
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
