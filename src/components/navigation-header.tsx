"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { FolderKanban, Maximize2, Mic, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePodium } from "@/context/podium-context";

export function NavigationHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeDeck, decks } = usePodium();

  if (pathname?.startsWith("/present") || pathname?.startsWith("/practice")) {
    return null;
  }

  const inStudio = pathname?.startsWith("/studio");

  const navigateTo = (href: string) => {
    if (pathname === href) return;
    router.push(href);
  };

  return (
    <header className="sticky top-0 z-40 h-14 w-full border-b border-rule bg-white">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => navigateTo("/")}
            className="flex items-center gap-2.5 text-left"
          >
            <span className="inline-block h-3.5 w-3.5 rounded-sm bg-cobalt" />
            <span className="font-display text-base font-bold tracking-tight text-ink">
              Decklin
            </span>
          </button>

          <nav className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigateTo("/")}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 font-sans text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "bg-paper-subtle text-ink"
                  : "text-ink-muted hover:bg-paper-subtle hover:text-ink"
              }`}
            >
              <FolderKanban className="h-4 w-4" />
              <span>Decks ({decks.length})</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo(`/studio/${activeDeck.id}`)}
              className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 font-sans text-sm font-medium transition-colors ${
                inStudio
                  ? "bg-paper-subtle text-ink"
                  : "text-ink-muted hover:bg-paper-subtle hover:text-ink"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Studio</span>
            </button>
          </nav>
        </div>

        {/* Practice and Present act on one deck. The decks list offers both on
            every row; a second global pair there only asks "which deck?" */}
        {inStudio && (
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-ink-muted md:inline mr-1">
              {activeDeck.title}
            </span>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigateTo(`/practice/${activeDeck.id}`)}
            >
              <Mic className="h-3.5 w-3.5" />
              Practice
            </Button>

            <Button
              variant="default"
              size="sm"
              onClick={() => navigateTo(`/present/${activeDeck.id}`)}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Present
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
