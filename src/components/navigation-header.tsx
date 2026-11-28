"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { FolderKanban, Mic, Play, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePodium } from "@/context/podium-context";

export function NavigationHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeDeck, decks, bumpRouteTransition } = usePodium();

  // Hide workspace top bar when inside full-screen Present Mode
  if (pathname?.startsWith("/present")) {
    return null;
  }

  const inStudio = pathname?.startsWith("/studio");

  const navigateWithShutter = (href: string, label: string) => {
    if (pathname === href) return;
    bumpRouteTransition(label);
    router.push(href);
  };

  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-ink bg-white">
      <div className="mx-auto flex h-full max-w-[1520px] items-stretch justify-between">
        {/* Application Identity */}
        <button
          type="button"
          onClick={() => navigateWithShutter("/", "DECKS WORKSPACE")}
          className="flex items-center gap-4 border-r border-ink px-6 text-left transition-colors hover:bg-paper-subtle"
        >
          <span className="inline-block h-4 w-4 bg-cobalt" />
          <div className="flex flex-col">
            <span className="font-display text-lg font-bold leading-none tracking-tight text-ink">
              PODIUM
            </span>
            <span className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              STAGE WORKSPACE
            </span>
          </div>
        </button>

        {/* App Views Navigation */}
        <nav className="flex items-stretch">
          <button
            type="button"
            onClick={() => navigateWithShutter("/", "DECKS WORKSPACE")}
            className={`flex items-center gap-2 border-r border-ink px-6 font-mono text-xs uppercase tracking-wider transition-colors ${
              pathname === "/"
                ? "bg-ink text-white"
                : "bg-white text-ink hover:bg-paper-subtle"
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            <span>Decks ({decks.length})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              navigateWithShutter(
                `/studio/${activeDeck.id}`,
                `STUDIO // ${activeDeck.title}`
              )
            }
            className={`flex items-center gap-2 border-r border-ink px-6 font-mono text-xs uppercase tracking-wider transition-colors ${
              inStudio
                ? "bg-ink text-white"
                : "bg-white text-ink hover:bg-paper-subtle"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Deck Studio</span>
            <span className="hidden border border-current px-1.5 py-0.5 text-[10px] sm:inline-block">
              {activeDeck.slides.length}S · {activeDeck.assets.length}A
            </span>
          </button>
        </nav>

        {/* Right: Active Deck Status + Present Launch */}
        <div className="flex items-center gap-4 px-6">
          <div className="hidden items-center gap-3 border border-rule-muted bg-paper-subtle px-3 py-1.5 font-mono text-[11px] lg:flex">
            <span className="inline-block h-2 w-2 bg-ink-muted" />
            <span className="uppercase text-ink-muted">MIC: OFF</span>
            <span className="text-rule-muted">|</span>
            <span className="max-w-[200px] truncate font-semibold text-ink">
              {activeDeck.title}
            </span>
          </div>

          <Button
            variant="default"
            onClick={() =>
              navigateWithShutter(
                `/present/${activeDeck.id}`,
                "PRESENT MODE · MIC ARMED"
              )
            }
          >
            <Mic className="h-4 w-4" />
            Present
            <Play className="h-3.5 w-3.5 fill-current" />
          </Button>
        </div>
      </div>
    </header>
  );
}
