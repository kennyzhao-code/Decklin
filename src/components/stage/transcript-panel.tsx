"use client";

import React, { useEffect, useRef } from "react";
import { Circle, Mic, MicOff } from "lucide-react";
import type { TranscriberStatus } from "@/lib/session/transcriber";
import type { Utterance } from "@/lib/session/types";

interface TranscriptPanelProps {
  utterances: Utterance[];
  status: TranscriberStatus;
  error: string | null;
  backend: string;
  dark: boolean;
}

const STATUS_LABEL: Record<TranscriberStatus, string> = {
  idle: "NOT RECORDING",
  connecting: "CONNECTING",
  listening: "RECORDING ROOM",
  stopped: "STOPPED",
  failed: "TRANSCRIPT OFFLINE",
};

/** Live record of the room, grouped under the slide that was up when it was said. */
export function TranscriptPanel({ utterances, status, error, backend, dark }: TranscriptPanelProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const border = dark ? "border-[#262626]" : "border-ink";

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [utterances.length]);

  // Consecutive utterances on the same slide share one heading.
  const groups: { slideIndex: number; slideTitle: string; items: Utterance[] }[] = [];
  for (const u of utterances) {
    const last = groups[groups.length - 1];
    if (last && last.slideIndex === u.slideIndex) last.items.push(u);
    else groups.push({ slideIndex: u.slideIndex, slideTitle: u.slideTitle, items: [u] });
  }

  return (
    <aside className={`flex w-full flex-col border-l ${border}`}>
      <div className={`flex items-center justify-between border-b ${border} px-3 py-2`}>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider">
          {status === "listening" ? (
            <Circle className="h-2.5 w-2.5 fill-red-500 text-red-500" />
          ) : status === "failed" ? (
            <MicOff className="h-3 w-3" />
          ) : (
            <Mic className="h-3 w-3" />
          )}
          {STATUS_LABEL[status]}
        </span>
        <span className="font-mono text-[10px] uppercase opacity-60">{backend}</span>
      </div>

      {error && (
        <p className="border-b border-red-500/40 bg-red-500/10 px-3 py-2 font-mono text-[11px] text-red-400">
          {error}
        </p>
      )}

      <div ref={scroller} className="flex-1 overflow-y-auto px-3 py-2">
        {utterances.length === 0 ? (
          <p className="font-mono text-[11px] opacity-50">
            {status === "listening"
              ? "Listening. Everything said in the room is recorded and tied to the slide on screen."
              : "Nothing captured yet."}
          </p>
        ) : (
          groups.map((g, i) => (
            <div key={`${g.slideIndex}-${i}`} className="mb-3">
              <p className="mb-1 font-mono text-[10px] uppercase tracking-wider opacity-50">
                {String(g.slideIndex + 1).padStart(2, "0")} · {g.slideTitle}
              </p>
              {g.items.map((u) => (
                <p
                  key={u.id}
                  className={`mb-1 text-[13px] leading-snug ${u.addressedToAgent ? "opacity-45" : ""}`}
                >
                  {u.addressedToAgent ? (
                    <span className="mr-1.5 font-mono text-[10px] uppercase">to decklin</span>
                  ) : (
                    u.role !== "unknown" && (
                      <span
                        className={`mr-1.5 font-mono text-[10px] uppercase ${
                          u.role === "room" ? "text-cobalt" : "opacity-50"
                        }`}
                      >
                        {u.role === "room" ? "room" : "you"}
                      </span>
                    )
                  )}
                  {u.text}
                </p>
              ))}
            </div>
          ))
        )}
      </div>

      <p className={`border-t ${border} px-3 py-1.5 font-mono text-[10px] uppercase opacity-50`}>
        {utterances.filter((u) => !u.addressedToAgent).length} lines · commands excluded
      </p>
    </aside>
  );
}
