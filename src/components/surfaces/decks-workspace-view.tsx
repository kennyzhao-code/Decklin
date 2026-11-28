"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Copy,
  Maximize2,
  Mic,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { usePodium } from "@/context/podium-context";
import { parseFilesIntoDeck } from "@/lib/deck-importer";

const UploadIngestionCanvas = dynamic(
  () =>
    import("@/components/three/upload-ingestion-canvas").then(
      (m) => m.UploadIngestionCanvas
    ),
  { ssr: false }
);

export function DecksWorkspaceView() {
  const router = useRouter();
  const {
    decks,
    activeDeck,
    setActiveDeckId,
    createDeck,
    importDeck,
    deleteDeck,
    duplicateDeck,
    uploadSignal,
  } = usePodium();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDragActive, setIsDragActive] = useState(false);
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newOccasion, setNewOccasion] = useState("");

  const filteredDecks = decks.filter(
    (d) =>
      d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.occasion.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createDeck(
      newTitle.trim() || "Untitled Presentation",
      newOccasion.trim() || "Live Presentation"
    );
    setNewDeckOpen(false);
    setNewTitle("");
    setNewOccasion("");
    router.push(`/studio/${created.id}`);
  };

  const openStudio = (deckId: string) => {
    setActiveDeckId(deckId);
    router.push(`/studio/${deckId}`);
  };

  const launchPractice = (deckId: string) => {
    setActiveDeckId(deckId);
    router.push(`/practice/${deckId}`);
  };

  const launchPresent = (deckId: string) => {
    setActiveDeckId(deckId);
    router.push(`/present/${deckId}`);
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 space-y-6">
      {/* Clean Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 text-left">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Presentations
          </h1>
          <p className="font-sans text-sm text-ink-muted">
            Create a deck, import slides, and link spreadsheets or demos you want
            to open by voice.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search decks..."
              className="pl-9"
            />
          </div>

          <Dialog open={newDeckOpen} onOpenChange={setNewDeckOpen}>
            <DialogTrigger asChild>
              <Button variant="default">
                <Plus className="h-4 w-4" />
                New presentation
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New presentation</DialogTitle>
                <DialogDescription>
                  Start a blank deck and add slides, speaker notes, and linked
                  assets in the editor.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateBlank} className="space-y-4">
                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-sm font-medium text-ink">
                    Title
                  </label>
                  <Input
                    autoFocus
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Q4 Product Review"
                  />
                </div>
                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-sm font-medium text-ink">
                    Context (optional)
                  </label>
                  <Input
                    value={newOccasion}
                    onChange={(e) => setNewOccasion(e.target.value)}
                    placeholder="e.g. Investor pitch · 15 min"
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" variant="default">
                    Create deck
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left 8 Columns: Decks Table */}
        <section className="lg:col-span-8">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Deck</TableHead>
                <TableHead>Slides & assets</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDecks.map((deck) => {
                const isSelected = deck.id === activeDeck.id;
                return (
                  <TableRow
                    key={deck.id}
                    onClick={() => setActiveDeckId(deck.id)}
                    className={`cursor-pointer ${
                      isSelected ? "bg-cobalt-soft/40" : ""
                    }`}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <span
                          className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${
                            isSelected ? "bg-cobalt" : "bg-rule"
                          }`}
                        />
                        <div>
                          <div className="font-display text-base font-semibold text-ink">
                            {deck.title}
                          </div>
                          <div className="font-sans text-xs text-ink-muted">
                            {deck.occasion} · Updated {deck.updatedAt}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-sans text-sm text-ink-muted">
                      {deck.slides.length} slides · {deck.assets.length} assets
                    </TableCell>
                    <TableCell className="text-right">
                      <div
                        className="inline-flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openStudio(deck.id)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => launchPractice(deck.id)}
                        >
                          <Mic className="h-3.5 w-3.5" />
                          Practice
                        </Button>
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => launchPresent(deck.id)}
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                          Present
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Duplicate"
                          onClick={() => duplicateDeck(deck.id)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        {decks.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Delete"
                            onClick={() => deleteDeck(deck.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>

        {/* Right 4 Columns: 3D Deck Upload */}
        <aside className="rounded-lg border border-rule bg-white p-5 lg:col-span-4 space-y-4">
          <div className="space-y-1 text-left">
            <h2 className="font-display text-base font-semibold text-ink">
              Import existing slides
            </h2>
            <p className="font-sans text-xs text-ink-muted">
              Supports Markdown, HTML, JSON, PDF, or slide images.
            </p>
          </div>

          <UploadIngestionCanvas
            isDragActive={isDragActive}
            ingestionCount={uploadSignal}
            slideCount={activeDeck.slides.length}
            sourceFormat={activeDeck.sourceFormat}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragActive(true);
            }}
            onDragLeave={() => setIsDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragActive(false);
              if (e.dataTransfer.files?.length) {
                parseFilesIntoDeck(e.dataTransfer.files, (parsed) => {
                  importDeck(parsed);
                });
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-md border border-dashed p-4 text-left transition-colors ${
              isDragActive
                ? "border-cobalt bg-cobalt-soft text-cobalt"
                : "border-rule bg-paper-subtle hover:border-cobalt hover:bg-white"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".md,.txt,.html,.htm,.json,.pdf,image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  parseFilesIntoDeck(e.target.files, (parsed) => {
                    importDeck(parsed);
                  });
                }
              }}
            />
            <div className="flex items-center justify-between">
              <span className="font-sans text-sm font-medium text-ink">
                Drop files here or click to browse
              </span>
              <Upload className="h-4 w-4 shrink-0 text-cobalt" />
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
