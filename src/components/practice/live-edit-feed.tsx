"use client";

import React, { useState } from "react";
import { Check, Keyboard, Loader2, Mic, RotateCcw, RotateCw, Sparkles, X } from "lucide-react";
import type { LiveEditEntry } from "@/lib/live-edit/use-live-edits";

interface LiveEditFeedProps {
  entries: LiveEditEntry[];
  canUndo: (e: LiveEditEntry) => boolean;
  onUndo: (id: string) => void;
  canRedo: (e: LiveEditEntry) => boolean;
  onRedo: (id: string) => void;
  onSubmit: (instruction: string) => void;
  dark?: boolean;
}

const STATUS: Record<LiveEditEntry["status"], { label: string; cls: string }> = {
  working: { label: "Editing…", cls: "text-cobalt" },
  applied: { label: "Applied", cls: "text-[#16A34A]" },
  "no-change": { label: "No change", cls: "opacity-70" },
  failed: { label: "Failed", cls: "text-[#DC2626]" },
  undone: { label: "Undone", cls: "opacity-60" },
};

/** Sidebar feed of live slide edits made in Practice by voice or typing. */
export function LiveEditFeed({ entries, canUndo, onUndo, canRedo, onRedo, onSubmit, dark }: LiveEditFeedProps) {
  const [text, setText] = useState("");
  const border = dark ? "border-[#262932]" : "border-rule";
  const card = dark ? "bg-[#111318]" : "bg-white";

  return (
    <section className="space-y-3" aria-label="Live edits">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-sans text-xs font-semibold text-cobalt">
          <Sparkles className="h-3.5 w-3.5" />
          Live edits
        </div>
        <span className="font-sans text-[11px] opacity-60">Say &ldquo;Decklin, …&rdquo;</span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSubmit(text.trim());
          setText("");
        }}
        className="flex gap-2"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Or type an edit: make the title blue"
          aria-label="Type a slide edit"
          className={`h-8 flex-1 rounded-md border ${border} ${
            dark ? "bg-[#161920] text-white placeholder:text-[#717680]" : "bg-white"
          } px-2.5 font-sans text-xs focus:border-cobalt focus:outline-none`}
        />
        <button
          type="submit"
          className="h-8 rounded-md bg-cobalt px-3 font-sans text-xs font-medium text-white hover:bg-cobalt-hover"
        >
          Edit
        </button>
      </form>

      {entries.length === 0 ? (
        <div className={`rounded-md border border-dashed ${border} p-3 font-sans text-xs leading-relaxed opacity-75`}>
          Edit the slide on screen as you rehearse. Try:
          <ul className="mt-1.5 space-y-0.5 font-mono text-[11px]">
            <li>&ldquo;Decklin, make the title bigger&rdquo;</li>
            <li>&ldquo;Decklin, change the headline to Q4 was our best quarter&rdquo;</li>
            <li>&ldquo;Decklin, add a bullet about 128% retention&rdquo;</li>
            <li>&ldquo;Decklin, make the background dark blue&rdquo;</li>
            <li>&ldquo;Decklin, undo that edit&rdquo; / &ldquo;Decklin, redo that edit&rdquo;</li>
          </ul>
        </div>
      ) : (
        <ol className="max-h-[52vh] space-y-2 overflow-y-auto pr-1" aria-live="polite">
          {entries.map((e) => {
            const st = STATUS[e.status];
            return (
              <li key={e.id} className={`rounded-md border ${border} ${card} p-2.5 text-left`}>
                <div className="flex items-center justify-between gap-2 font-sans text-[11px]">
                  <span className="inline-flex items-center gap-1 opacity-60">
                    {e.source === "voice" ? <Mic className="h-3 w-3" /> : <Keyboard className="h-3 w-3" />}
                    {e.at} · Slide {e.slideNumber}
                  </span>
                  <span className={`inline-flex items-center gap-1 font-medium ${st.cls}`}>
                    {e.status === "working" && <Loader2 className="h-3 w-3 animate-spin" />}
                    {e.status === "applied" && <Check className="h-3 w-3" />}
                    {e.status === "failed" && <X className="h-3 w-3" />}
                    {st.label}
                    {e.ms != null && e.status === "applied" && <span className="opacity-60">· {(e.ms / 1000).toFixed(1)}s</span>}
                  </span>
                </div>
                <p className="mt-1 font-sans text-xs italic opacity-80">&ldquo;{e.instruction}&rdquo;</p>
                {(e.summary || e.error) && (
                  <p className={`mt-1 font-sans text-xs ${e.error ? "text-[#DC2626]" : ""}`}>{e.error ?? e.summary}</p>
                )}
                {(canUndo(e) || canRedo(e)) && (
                  <div className="mt-1.5 flex items-center gap-3">
                    {canUndo(e) && (
                      <button
                        type="button"
                        onClick={() => onUndo(e.id)}
                        className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-cobalt hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </button>
                    )}
                    {canRedo(e) && (
                      <button
                        type="button"
                        onClick={() => onRedo(e.id)}
                        className="inline-flex items-center gap-1 font-sans text-[11px] font-medium text-cobalt hover:underline"
                      >
                        <RotateCw className="h-3 w-3" />
                        Redo
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
