"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Copy, Maximize2, Mic, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NewDeckDialog } from "@/components/deck-creation/new-deck-dialog";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { usePodium } from "@/context/podium-context";
import { parseFilesIntoDeck } from "@/lib/deck-importer";
import type { PitchDeck } from "@/lib/pitch-data";
import { loadSessions, type SessionRecord } from "@/lib/session/types";

/** Slides render at stage size and are scaled down, so a thumbnail looks exactly like Present. */
const STAGE_W = 1280;
const STAGE_H = 720;

/** What a presenter can say: the voice side's real commands, as a quick reference. */
const SAY = [
  { phrase: "Decklin, next slide", does: "Move through the deck" },
  { phrase: "Decklin, pull up the metrics", does: "Open a sheet over the slide" },
  { phrase: "Decklin, open Excel", does: "Bring an open app forward" },
  { phrase: "Decklin, make the title bold", does: "Edit the slide on screen" },
  { phrase: "Decklin, undo", does: "Take back the last edit" },
];

export function DecksWorkspaceView() {
  const router = useRouter();
  const { decks, activeDeck, setActiveDeckId, importDeck, deleteDeck, duplicateDeck } = usePodium();
  const [searchQuery, setSearchQuery] = useState("");

  const q = searchQuery.toLowerCase();
  const filteredDecks = decks.filter(
    (d) => d.title.toLowerCase().includes(q) || d.occasion.toLowerCase().includes(q)
  );

  const openStudio = (deckId: string) => {
    setActiveDeckId(deckId);
    router.push(`/studio/${deckId}`);
  };
  const launchPresent = (deckId: string) => {
    setActiveDeckId(deckId);
    router.push(`/present/${deckId}`);
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink">Presentations</h1>
          <p className="max-w-[60ch] text-sm text-ink-muted">
            Talk through your deck. Slides, sheets and demos follow your voice, and the room is written up
            when you finish.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* A search box over a handful of decks is furniture, not a feature. */}
          {decks.length > 5 && (
            <div className="relative w-60">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search decks"
                aria-label="Search decks"
                className="pl-9"
              />
            </div>
          )}
          <NewDeckDialog />
        </div>
      </div>

      <section aria-label="Decks" className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filteredDecks.map((deck) => (
          <DeckCard
            key={deck.id}
            deck={deck}
            selected={deck.id === activeDeck.id}
            canDelete={decks.length > 1}
            onEdit={() => openStudio(deck.id)}
            onPresent={() => launchPresent(deck.id)}
            onDuplicate={() => duplicateDeck(deck.id)}
            onDelete={() => deleteDeck(deck.id)}
          />
        ))}
        <NewDeckDialog
          trigger={
            <button type="button" className={`${tileClass} flex-col gap-3`}>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-cobalt-soft text-cobalt transition-colors group-hover:bg-cobalt group-hover:text-white">
                <Plus className="h-5 w-5" />
              </span>
              <span className="text-center">
                <span className="block font-display text-[15px] font-semibold text-ink">New presentation</span>
                <span className="mt-0.5 block text-xs text-ink-muted">Draft one from a brief or your files</span>
              </span>
            </button>
          }
        />
        <ImportTile onImport={importDeck} />
      </section>

      <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-3">
        <RecentSessions />
        <section aria-labelledby="say-heading" className="self-start overflow-hidden rounded-lg border border-rule bg-white">
          <header className="flex items-center gap-2 border-b border-rule px-5 py-3.5">
            <Mic className="h-4 w-4 text-cobalt" />
            <h2 id="say-heading" className="font-display text-[15px] font-semibold text-ink">
              Say it while you present
            </h2>
          </header>
          <ul className="divide-y divide-rule-muted">
            {SAY.map((s) => (
              <li key={s.phrase} className="px-5 py-3">
                <p className="text-sm font-medium text-ink">“{s.phrase}”</p>
                <p className="mt-0.5 text-xs text-ink-muted">{s.does}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

/** Shared look for the dashed "create" tiles, sized like a deck card. */
const tileClass =
  "group flex min-h-[248px] w-full items-center justify-center rounded-lg border border-dashed border-rule bg-paper-subtle/60 p-6 transition-colors hover:border-cobalt hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt focus-visible:ring-offset-2";

function DeckCard({
  deck,
  selected,
  canDelete,
  onEdit,
  onPresent,
  onDuplicate,
  onDelete,
}: {
  deck: PitchDeck;
  selected: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onPresent: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const cover = deck.slides[0];
  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-lg border bg-white transition-colors focus-within:border-ink/30 hover:border-ink/30 ${
        selected ? "border-cobalt/60" : "border-rule"
      }`}
    >
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Edit ${deck.title}`}
        className="relative block border-b border-rule bg-paper-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cobalt"
      >
        {cover ? (
          <SlideThumb deck={deck} />
        ) : (
          <div className="grid aspect-video place-items-center text-xs text-ink-subtle">No slides yet</div>
        )}
      </button>

      {/* Secondary actions surface on hover or keyboard focus, so the card stays quiet at rest. */}
      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconAction label="Duplicate" onClick={onDuplicate}>
          <Copy className="h-3.5 w-3.5" />
        </IconAction>
        {canDelete && (
          <IconAction label="Delete" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" />
          </IconAction>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <h3 className="truncate font-display text-[15px] font-semibold text-ink" title={deck.title}>
            {deck.title}
          </h3>
          <p className="mt-0.5 truncate text-xs text-ink-muted">
            {deck.slides.length} {deck.slides.length === 1 ? "slide" : "slides"}
            {deck.assets.length > 0 && ` · ${deck.assets.length} ${deck.assets.length === 1 ? "asset" : "assets"}`}
            {" · "}
            {deck.occasion}
          </p>
        </div>
        <div className="mt-auto flex items-center gap-2">
          <Button size="sm" onClick={onPresent} className="flex-1">
            <Maximize2 className="h-3.5 w-3.5" />
            Present
          </Button>
          <Button size="sm" variant="outline" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        </div>
      </div>
    </article>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="grid h-7 w-7 place-items-center rounded-md border border-rule bg-white/95 text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
    >
      {children}
    </button>
  );
}

/** The deck's first slide at stage size, scaled to the card. */
function SlideThumb({ deck }: { deck: PitchDeck }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / STAGE_W);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const slide = deck.slides[0];
  return (
    <div ref={box} className="relative aspect-video overflow-hidden" aria-hidden>
      {scale > 0 && (
        <div
          className="pointer-events-none absolute left-0 top-0 origin-top-left"
          style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})` }}
        >
          <div className="h-full w-full [&_article]:rounded-none [&_article]:border-0">
            <SlideRenderer
              slide={slide}
              totalSlides={deck.slides.length}
              linkedAsset={deck.assets.find((a) => a.id === slide.linkedAssetId)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function ImportTile({ onImport }: { onImport: (deck: PitchDeck) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const take = (files: FileList | null) => {
    if (files?.length) parseFilesIntoDeck(files, (parsed) => onImport(parsed));
  };
  return (
    <button
      type="button"
      onClick={() => input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        take(e.dataTransfer.files);
      }}
      className={`${tileClass} flex-col gap-3 ${dragging ? "border-cobalt bg-cobalt-soft" : ""}`}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept=".md,.txt,.html,.htm,.json,.pdf,image/*"
        className="hidden"
        onChange={(e) => take(e.target.files)}
      />
      <span className="grid h-10 w-10 place-items-center rounded-full border border-rule bg-white text-ink-muted transition-colors group-hover:border-cobalt group-hover:text-cobalt">
        <Upload className="h-[18px] w-[18px]" />
      </span>
      <span className="text-center">
        <span className="block font-display text-[15px] font-semibold text-ink">
          {dragging ? "Drop to import" : "Import a deck"}
        </span>
        <span className="mt-0.5 block text-xs text-ink-muted">PDF, slide images, Markdown, HTML or JSON</span>
      </span>
    </button>
  );
}

/** Past sessions from this browser (the room recorder saves them), newest first. */
function RecentSessions() {
  // Read after mount: sessions live in localStorage, which the server render can't see.
  const [sessions, setSessions] = useState<SessionRecord[] | null>(null);
  useEffect(() => {
    setSessions(
      loadSessions()
        .filter((s) => s.utterances.length > 0)
        .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
        .slice(0, 5)
    );
  }, []);

  return (
    <section aria-labelledby="sessions-heading" className="lg:col-span-2">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="sessions-heading" className="font-display text-lg font-semibold tracking-tight text-ink">
          Recent sessions
        </h2>
        {sessions && sessions.length > 0 && <span className="text-xs text-ink-subtle">Notes stay in this browser</span>}
      </div>
      <div className="overflow-hidden rounded-lg border border-rule bg-white">
        {sessions === null ? (
          <div className="h-[88px]" />
        ) : sessions.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-ink">No sessions yet</p>
            <p className="mx-auto mt-1 max-w-[46ch] text-xs leading-relaxed text-ink-muted">
              Present a deck and Decklin keeps the transcript, the questions you were asked and a draft
              follow-up email.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-rule-muted">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/notes/${s.id}`}
                  className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-paper-subtle focus-visible:bg-paper-subtle focus-visible:outline-none"
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${s.notes ? "bg-cobalt" : "bg-rule"}`}
                    title={s.notes ? "Notes ready" : "No notes yet"}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{s.deckTitle}</span>
                    <span className="mt-0.5 block truncate text-xs text-ink-muted">{sessionLine(s)}</span>
                  </span>
                  <span className="hidden shrink-0 text-xs tabular-nums text-ink-subtle sm:block">
                    {relativeTime(s.startedAt)}
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-cobalt" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function sessionLine(s: SessionRecord) {
  const parts: string[] = [];
  if (s.endedAt) {
    const min = Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60000));
    parts.push(`${min} min`);
  }
  parts.push(`${s.utterances.length} ${s.utterances.length === 1 ? "line" : "lines"}`);
  if (s.notes) {
    const n = s.notes.questions.length;
    parts.push(n === 0 ? "no questions" : `${n} ${n === 1 ? "question" : "questions"}`);
  } else {
    parts.push("notes not written yet");
  }
  return parts.join(" · ");
}

function relativeTime(iso: string) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
