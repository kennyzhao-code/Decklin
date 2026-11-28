"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  Copy,
  Mic,
  Plus,
  Search,
  SlidersHorizontal,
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

const SpatialStageRig = dynamic(
  () =>
    import("@/components/three/spatial-stage-rig").then(
      (m) => m.SpatialStageRig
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
    bumpRouteTransition,
  } = usePodium();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDragActive, setIsDragActive] = useState(false);
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newOccasion, setNewOccasion] = useState("");
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0);

  const filteredDecks = decks.filter(
    (d) =>
      d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.occasion.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleCreateBlank = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createDeck(
      newTitle.trim() || "Untitled Presentation",
      newOccasion.trim() || "Live Session"
    );
    setNewDeckOpen(false);
    setNewTitle("");
    setNewOccasion("");
    bumpRouteTransition(`STUDIO // ${created.title}`);
    router.push(`/studio/${created.id}`);
  };

  const openStudio = (deckId: string, title: string) => {
    setActiveDeckId(deckId);
    bumpRouteTransition(`STUDIO // ${title}`);
    router.push(`/studio/${deckId}`);
  };

  const launchPresent = (deckId: string) => {
    setActiveDeckId(deckId);
    bumpRouteTransition("PRESENT MODE · MIC ARMED");
    router.push(`/present/${deckId}`);
  };

  return (
    <main className="mx-auto max-w-[1520px] border-x border-b border-ink bg-white">
      {/* Workspace Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink bg-paper-subtle px-6 py-4">
        <div className="space-y-0.5 text-left">
          <div className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
            WORKSPACE // PRESENTATIONS
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Decks & Stage Configurations
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-ink-muted" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter decks..."
              className="pl-9"
            />
          </div>

          <Dialog open={newDeckOpen} onOpenChange={setNewDeckOpen}>
            <DialogTrigger asChild>
              <Button variant="default">
                <Plus className="h-4 w-4" />
                New Presentation
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Blank Presentation</DialogTitle>
                <DialogDescription>
                  Initializes a clean deck in Deck Studio where you can author
                  slides, HTML artifacts, and bind external browser tabs.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateBlank} className="space-y-4">
                <div className="space-y-1 text-left">
                  <label className="font-mono text-xs uppercase">
                    Presentation Title
                  </label>
                  <Input
                    autoFocus
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Series A Pitch / CS229 Final Project"
                  />
                </div>
                <div className="space-y-1 text-left">
                  <label className="font-mono text-xs uppercase">
                    Context / Room Type
                  </label>
                  <Input
                    value={newOccasion}
                    onChange={(e) => setNewOccasion(e.target.value)}
                    placeholder="In-Person Pitch · 15 Min"
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" variant="default">
                    Create & Open Studio
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Main 7 / 5 Application Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT 7 COLUMNS: DECKS TABLE */}
        <section className="border-b border-ink p-6 md:p-8 lg:col-span-7 lg:border-b-0 lg:border-r space-y-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
              LOCAL DECK LIBRARY ({filteredDecks.length})
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              AUTO-SAVED TO BROWSER STORAGE
            </span>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Presentation</TableHead>
                <TableHead>Format</TableHead>
                <TableHead>Inventory</TableHead>
                <TableHead className="text-right">Workspace Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDecks.map((deck) => {
                const isSelected = deck.id === activeDeck.id;
                return (
                  <TableRow
                    key={deck.id}
                    onClick={() => {
                      setActiveDeckId(deck.id);
                      setPreviewSlideIdx(0);
                    }}
                    className={`cursor-pointer ${
                      isSelected ? "bg-paper-subtle" : ""
                    }`}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isSelected && (
                          <span className="inline-block h-2.5 w-2.5 shrink-0 bg-cobalt" />
                        )}
                        <div>
                          <div className="font-display font-bold text-ink">
                            {deck.title}
                          </div>
                          <div className="font-mono text-[11px] text-ink-muted">
                            {deck.occasion} · Updated {deck.updatedAt}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <span className="border border-ink bg-white px-2 py-0.5 text-[10px]">
                        {deck.sourceFormat}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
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
                          onClick={() => openStudio(deck.id, deck.title)}
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Studio
                        </Button>
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => launchPresent(deck.id)}
                        >
                          <Mic className="h-3.5 w-3.5" />
                          Present
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Duplicate Deck"
                          onClick={() => duplicateDeck(deck.id)}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                        {decks.length > 1 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Delete Deck"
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

        {/* RIGHT 5 COLUMNS: 3D DECK IMPORTER + SELECTED DECK SPATIAL PREVIEW */}
        <aside className="flex flex-col divide-y divide-ink lg:col-span-5">
          {/* Top Module: 3D Prebuilt Deck Upload & Ingestion */}
          <div className="p-6 md:p-8 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                IMPORT PREBUILT PRESENTATION
              </span>
              <span className="font-mono text-[11px] text-cobalt">
                .MD · .HTML · .JSON · .PDF · IMAGES
              </span>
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
              className={`cursor-pointer border border-dashed p-4 text-left transition-colors ${
                isDragActive
                  ? "border-cobalt bg-cobalt text-white"
                  : "border-ink bg-paper-subtle hover:border-cobalt hover:bg-white"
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
                <span className="font-mono text-xs font-semibold uppercase">
                  Drop Presentation File(s) or Click to Browse
                </span>
                <Upload className="h-4 w-4 shrink-0" />
              </div>
              <p
                className={`mt-1 font-sans text-xs ${
                  isDragActive ? "text-white" : "text-ink-muted"
                }`}
              >
                Markdown (--- dividers), HTML &lt;section&gt; artifacts, JSON
                manifests, PDFs, or slide image sets.
              </p>
            </div>
          </div>

          {/* Bottom Module: Selected Deck 3D Spatial Inspector */}
          <div className="p-6 md:p-8 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-left">
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  SELECTED DECK 3D GRAPH
                </span>
                <h2 className="font-display text-lg font-bold text-ink">
                  {activeDeck.title}
                </h2>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => openStudio(activeDeck.id, activeDeck.title)}
              >
                Edit in Studio
              </Button>
            </div>

            <div className="h-[280px] border border-ink">
              <SpatialStageRig
                slides={activeDeck.slides}
                assets={activeDeck.assets}
                activeSlideIndex={previewSlideIdx}
                activeAssetId={null}
                uploadSignal={uploadSignal}
                onSelectSlide={(idx) => setPreviewSlideIdx(idx)}
              />
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
