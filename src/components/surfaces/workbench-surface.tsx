"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Maximize2,
  Mic,
  PenLine,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SlideRenderer } from "@/components/stage/slide-renderer";
import { CanvasSlideView } from "@/components/stage/canvas-slide";
import { SlideCanvasEditor } from "@/components/editor/slide-canvas-editor";
import { defaultCanvasElements, elementsFromSlide, plainText } from "@/lib/canvas";
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { usePodium } from "@/context/podium-context";
import {
  AssetKind,
  AssetOpenBehavior,
  PitchSlide,
  SlideLayoutType,
} from "@/lib/pitch-data";
import { parseCSVToRows, parseFilesIntoDeck } from "@/lib/deck-importer";

const SpatialStageRig = dynamic(
  () =>
    import("@/components/three/spatial-stage-rig").then(
      (m) => m.SpatialStageRig
    ),
  { ssr: false }
);

const UploadIngestionCanvas = dynamic(
  () =>
    import("@/components/three/upload-ingestion-canvas").then(
      (m) => m.UploadIngestionCanvas
    ),
  { ssr: false }
);

interface WorkbenchSurfaceProps {
  deckId?: string;
}

export function WorkbenchSurface({ deckId }: WorkbenchSurfaceProps) {
  const router = useRouter();
  const {
    decks,
    activeDeck,
    activeDeckId,
    setActiveDeckId,
    updateDeckMeta,
    importDeck,
    currentSlideIndex,
    setCurrentSlideIndex,
    addSlide,
    updateSlide,
    moveSlide,
    duplicateSlide,
    deleteSlide,
    addAsset,
    removeAsset,
    uploadSignal,
  } = usePodium();

  // Only switch decks when the URL names a different one: setActiveDeckId also resets the
  // current slide to 1, so calling it on every deck edit would jump away from the slide being edited.
  useEffect(() => {
    if (deckId && deckId !== activeDeckId && decks.some((d) => d.id === deckId)) {
      setActiveDeckId(deckId);
    }
  }, [deckId, decks, activeDeckId, setActiveDeckId]);

  const [canvasView, setCanvasView] = useState<"2d" | "3d">("2d");
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const slideImageInputRef = useRef<HTMLInputElement>(null);

  const [assetDialogOpen, setAssetDialogOpen] = useState(false);
  const [assetKey, setAssetKey] = useState("");
  const [assetTitle, setAssetTitle] = useState("");
  const [assetKind, setAssetKind] = useState<AssetKind>("spreadsheet");
  const [assetOpenBehavior, setAssetOpenBehavior] =
    useState<AssetOpenBehavior>("overlay");
  const [assetUrl, setAssetUrl] = useState("");
  const [assetAliases, setAssetAliases] = useState("");
  const [csvPaste, setCsvPaste] = useState("");

  const activeSlide =
    activeDeck.slides[currentSlideIndex] ?? activeDeck.slides[0];
  const boundAsset = activeDeck.assets.find(
    (a) => a.id === activeSlide?.linkedAssetId
  );
  const previewAsset = activeDeck.assets.find((a) => a.id === previewAssetId);
  const isCanvas = activeSlide?.layout === "canvas";

  // Browser storage holds about 5 MB; big images can push a deck past it.
  const deckBytes = useMemo(() => JSON.stringify(activeDeck).length, [activeDeck]);
  const storageNearlyFull = deckBytes > 4_000_000;

  const convertToCanvas = (slide: PitchSlide) =>
    updateSlide(activeDeck.id, slide.id, { layout: "canvas", elements: elementsFromSlide(slide) });

  /** Save editor changes; keep the slide title (used by voice) in step with the first text box. */
  const handleCanvasChange = (patch: Partial<PitchSlide>) => {
    if (!activeSlide) return;
    const next: Partial<PitchSlide> = { ...patch };
    if (patch.elements) {
      const firstText = (els: PitchSlide["elements"]) => els?.find((e) => e.type === "text");
      const before = firstText(activeSlide.elements);
      const after = firstText(patch.elements);
      const oldText = before && before.type === "text" ? plainText(before.html) : "";
      const newText = after && after.type === "text" ? plainText(after.html) : "";
      const titleFollowsText =
        !activeSlide.title.trim() || /^untitled slide$/i.test(activeSlide.title.trim()) || activeSlide.title === oldText;
      const placeholder = /^click to (add|edit)/i.test(newText);
      if (newText && !placeholder && titleFollowsText && newText !== activeSlide.title) {
        next.title = newText.slice(0, 120);
      }
    }
    updateSlide(activeDeck.id, activeSlide.id, next);
  };

  const handleRegisterAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetKey.trim() || !assetTitle.trim()) return;
    const cleanKey = assetKey.trim().toLowerCase().replace(/\s+/g, "-");
    const aliases = assetAliases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedSheet =
      assetKind === "spreadsheet" && csvPaste.trim()
        ? parseCSVToRows(csvPaste)
        : undefined;

    addAsset(activeDeck.id, {
      key: cleanKey,
      title: assetTitle.trim(),
      kind: assetKind,
      openBehavior: assetOpenBehavior,
      url: assetUrl.trim() || "https://example.org",
      voiceAliases: aliases.length > 0 ? aliases : [cleanKey],
      notes: "",
      spreadsheetHeaders: parsedSheet?.headers,
      spreadsheetRows: parsedSheet?.rows,
    });

    setAssetKey("");
    setAssetTitle("");
    setAssetUrl("");
    setAssetAliases("");
    setCsvPaste("");
    setAssetDialogOpen(false);
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-5">
      {/* Top Deck Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-rule bg-white px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={activeDeck.title}
            onChange={(e) =>
              updateDeckMeta(activeDeck.id, { title: e.target.value })
            }
            aria-label="Deck title"
            className="rounded-md border border-transparent px-2 py-1 font-display text-lg font-bold text-ink hover:border-rule focus:border-cobalt focus:outline-none"
          />
          <input
            type="text"
            value={activeDeck.occasion}
            onChange={(e) =>
              updateDeckMeta(activeDeck.id, { occasion: e.target.value })
            }
            aria-label="Deck context"
            className="rounded-md border border-transparent px-2 py-1 font-sans text-sm text-ink-muted hover:border-rule focus:border-cobalt focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <Dialog open={importModalOpen} onOpenChange={setImportModalOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Upload className="h-3.5 w-3.5" />
                Import file
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Import presentation</DialogTitle>
                <DialogDescription>
                  Upload Markdown, HTML, JSON, PDF, or slide images into a new
                  deck.
                </DialogDescription>
              </DialogHeader>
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
                      const saved = importDeck(parsed);
                      setImportModalOpen(false);
                      router.push(`/studio/${saved.id}`);
                    });
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-md border border-dashed border-rule bg-paper-subtle p-5 text-center font-sans text-sm text-ink-muted hover:border-cobalt hover:bg-white hover:text-ink"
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
                        const saved = importDeck(parsed);
                        setImportModalOpen(false);
                        router.push(`/studio/${saved.id}`);
                      });
                    }
                  }}
                />
                Drop file(s) here or click to browse
              </div>
            </DialogContent>
          </Dialog>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              router.push(`/practice/${activeDeck.id}`);
            }}
          >
            <Mic className="h-3.5 w-3.5" />
            Practice
          </Button>

          <Button
            variant="default"
            size="sm"
            onClick={() => {
              router.push(`/present/${activeDeck.id}`);
            }}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Present
          </Button>
        </div>
      </div>

      {/* 3-Pane Studio Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Pane 1: Slides List */}
        <aside className="rounded-lg border border-rule bg-white p-4 lg:col-span-2 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-sans text-sm font-semibold text-ink">
              Slides ({activeDeck.slides.length})
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                addSlide(activeDeck.id, {
                  layout: "canvas",
                  title: "",
                  subtitle: "",
                  bullets: [],
                  elements: defaultCanvasElements(),
                })
              }
            >
              <Plus className="h-3.5 w-3.5" />
              Add slide
            </Button>
          </div>

          <div className="space-y-2">
            {activeDeck.slides.map((slide, idx) => {
              const selected = idx === currentSlideIndex;
              const linked = activeDeck.assets.find(
                (a) => a.id === slide.linkedAssetId
              );
              return (
                <div
                  key={slide.id}
                  onClick={() => {
                    setPreviewAssetId(null);
                    setCurrentSlideIndex(idx);
                  }}
                  className={`cursor-pointer rounded-md border p-3 text-left transition-colors ${
                    selected
                      ? "border-cobalt bg-cobalt-soft/50"
                      : "border-rule bg-white hover:bg-paper-subtle"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-cobalt">
                      {slide.code} · {slide.section}
                    </span>
                    {linked && (
                      <span className="rounded-sm bg-cobalt px-1.5 py-0.5 font-sans text-[11px] font-medium text-white">
                        {linked.key}
                      </span>
                    )}
                  </div>
                  {slide.layout === "canvas" ? (
                    <div className="pointer-events-none mt-1.5 overflow-hidden rounded-sm border border-rule">
                      <CanvasSlideView slide={slide} />
                    </div>
                  ) : (
                    <p className="mt-1 line-clamp-2 font-display text-sm font-semibold text-ink">
                      {slide.title}
                    </p>
                  )}

                  {selected && (
                    <div
                      className="mt-2.5 flex items-center gap-1 border-t border-rule pt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSlide(activeDeck.id, slide.id, "up")}
                        className="rounded-sm p-1 text-ink-muted hover:bg-white hover:text-ink disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeDeck.slides.length - 1}
                        onClick={() =>
                          moveSlide(activeDeck.id, slide.id, "down")
                        }
                        className="rounded-sm p-1 text-ink-muted hover:bg-white hover:text-ink disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateSlide(activeDeck.id, slide.id)}
                        className="rounded-sm p-1 text-ink-muted hover:bg-white hover:text-ink"
                        title="Duplicate slide"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {activeDeck.slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteSlide(activeDeck.id, slide.id)}
                          className="ml-auto rounded-sm p-1 text-ink-muted hover:bg-white hover:text-destructive"
                          title="Delete slide"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Pane 2: Preview & Editor */}
        <section className="rounded-lg border border-rule bg-white p-5 lg:col-span-7 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-sans text-sm font-semibold text-ink">
                Slide {activeSlide?.code} {isCanvas ? "editor" : "preview"}
              </span>
              {activeSlide && !isCanvas && canvasView === "2d" && !previewAsset && (
                <Button variant="outline" size="sm" onClick={() => convertToCanvas(activeSlide)}>
                  <PenLine className="h-3.5 w-3.5" />
                  Edit freely
                </Button>
              )}
            </div>
            <div className="inline-flex rounded-md border border-rule bg-paper-subtle p-0.5">
              <button
                type="button"
                onClick={() => setCanvasView("2d")}
                className={`rounded-sm px-3 py-1 font-sans text-xs font-medium ${
                  canvasView === "2d"
                    ? "bg-white text-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                2D Slide
              </button>
              <button
                type="button"
                onClick={() => setCanvasView("3d")}
                className={`rounded-sm px-3 py-1 font-sans text-xs font-medium ${
                  canvasView === "3d"
                    ? "bg-white text-ink"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                3D View
              </button>
            </div>
          </div>

          {previewAsset ? (
            <div className="min-h-[360px]">
              <AssetOverlayDrawer
                asset={previewAsset}
                onClose={() => setPreviewAssetId(null)}
              />
            </div>
          ) : canvasView === "3d" ? (
            <div className="h-[360px] overflow-hidden rounded-md border border-rule">
              <SpatialStageRig
                slides={activeDeck.slides}
                assets={activeDeck.assets}
                activeSlideIndex={currentSlideIndex}
                activeAssetId={previewAssetId}
                uploadSignal={uploadSignal}
                onSelectSlide={(idx) => setCurrentSlideIndex(idx)}
              />
            </div>
          ) : activeSlide && isCanvas ? (
            <>
              {storageNearlyFull && (
                <p className="rounded-md border border-rule bg-paper-subtle px-3 py-2 font-sans text-xs text-ink">
                  This deck is close to the browser&apos;s storage limit (about 5 MB). Large images may not be
                  saved. Remove or replace some images to be safe.
                </p>
              )}
              <SlideCanvasEditor slide={activeSlide} onChange={handleCanvasChange} />
            </>
          ) : (
            activeSlide && (
              <div className="min-h-[360px]">
                <SlideRenderer
                  slide={activeSlide}
                  totalSlides={activeDeck.slides.length}
                  linkedAsset={boundAsset}
                  compact
                  onTriggerLinkedAsset={() => {
                    if (boundAsset) setPreviewAssetId(boundAsset.id);
                  }}
                />
              </div>
            )
          )}

          {activeSlide && (
            <Tabs defaultValue="content" className="w-full">
              <TabsList>
                <TabsTrigger value="content">Content</TabsTrigger>
                <TabsTrigger value="metrics">Key figures</TabsTrigger>
                <TabsTrigger value="notes">Speaker notes & cues</TabsTrigger>
              </TabsList>

              <TabsContent
                value="content"
                className="space-y-4 rounded-md border border-rule bg-paper-subtle p-4"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 text-left">
                    <label className="font-sans text-xs font-medium text-ink">
                      Section label
                    </label>
                    <Input
                      value={activeSlide.section}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          section: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5 text-left">
                    <label className="font-sans text-xs font-medium text-ink">
                      Layout
                    </label>
                    <Select
                      value={activeSlide.layout}
                      onValueChange={(val) =>
                        val === "canvas" && !isCanvas
                          ? convertToCanvas(activeSlide)
                          : updateSlide(activeDeck.id, activeSlide.id, {
                              layout: val as SlideLayoutType,
                            })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cover">Cover / Opening</SelectItem>
                        <SelectItem value="thesis">Standard bullets</SelectItem>
                        <SelectItem value="metrics-callout">
                          Bullets + Key figures
                        </SelectItem>
                        <SelectItem value="html-artifact">
                          HTML artifact
                        </SelectItem>
                        <SelectItem value="image">Image slide</SelectItem>
                        <SelectItem value="canvas">Freeform (edit freely)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-xs font-medium text-ink">
                    {isCanvas ? "Slide title (for voice commands and the slide list)" : "Headline"}
                  </label>
                  <Input
                    value={activeSlide.title}
                    onChange={(e) =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        title: e.target.value,
                      })
                    }
                  />
                </div>

                {!isCanvas && (<>
                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-xs font-medium text-ink">
                    Subtitle
                  </label>
                  <Input
                    value={activeSlide.subtitle}
                    onChange={(e) =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        subtitle: e.target.value,
                      })
                    }
                  />
                </div>

                {activeSlide.layout === "html-artifact" ? (
                  <div className="space-y-1.5 text-left">
                    <label className="font-sans text-xs font-medium text-ink">
                      HTML markup
                    </label>
                    <textarea
                      rows={5}
                      value={activeSlide.htmlSnippet ?? ""}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          htmlSnippet: e.target.value,
                        })
                      }
                      className="w-full rounded-md border border-rule bg-white p-3 font-mono text-xs focus:border-cobalt focus:outline-none"
                    />
                  </div>
                ) : activeSlide.layout === "image" ? (
                  <div className="space-y-1.5 text-left">
                    <label className="font-sans text-xs font-medium text-ink">
                      Image URL or upload
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={activeSlide.imageUrl ?? ""}
                        onChange={(e) =>
                          updateSlide(activeDeck.id, activeSlide.id, {
                            imageUrl: e.target.value,
                          })
                        }
                        placeholder="https://..."
                      />
                      <input
                        ref={slideImageInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            updateSlide(activeDeck.id, activeSlide.id, {
                              imageUrl: URL.createObjectURL(file),
                            });
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => slideImageInputRef.current?.click()}
                      >
                        Upload
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 text-left">
                    <label className="font-sans text-xs font-medium text-ink">
                      Bullet points (one per line)
                    </label>
                    <textarea
                      rows={4}
                      value={activeSlide.bullets.join("\n")}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          bullets: e.target.value.split("\n"),
                        })
                      }
                      className="w-full rounded-md border border-rule bg-white p-3 font-sans text-sm focus:border-cobalt focus:outline-none"
                    />
                  </div>
                )}
                </>)}
              </TabsContent>

              <TabsContent
                value="metrics"
                className="space-y-3 rounded-md border border-rule bg-paper-subtle p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-sans text-xs font-medium text-ink">
                    Callout figures (up to 3)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(activeSlide.stats?.length ?? 0) >= 3}
                    onClick={() =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        stats: [
                          ...(activeSlide.stats ?? []),
                          { label: "Metric", value: "100%", delta: "+10%" },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add figure
                  </Button>
                </div>

                {(activeSlide.stats ?? []).map((st, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input
                      className="col-span-4"
                      value={st.label}
                      placeholder="Label"
                      onChange={(e) => {
                        const next = [...(activeSlide.stats ?? [])];
                        next[idx] = { ...next[idx], label: e.target.value };
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    />
                    <Input
                      className="col-span-4"
                      value={st.value}
                      placeholder="Value"
                      onChange={(e) => {
                        const next = [...(activeSlide.stats ?? [])];
                        next[idx] = { ...next[idx], value: e.target.value };
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    />
                    <Input
                      className="col-span-3"
                      value={st.delta ?? ""}
                      placeholder="Change"
                      onChange={(e) => {
                        const next = [...(activeSlide.stats ?? [])];
                        next[idx] = { ...next[idx], delta: e.target.value };
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="col-span-1"
                      onClick={() => {
                        const next = (activeSlide.stats ?? []).filter(
                          (_, i) => i !== idx
                        );
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </TabsContent>

              <TabsContent
                value="notes"
                className="space-y-4 rounded-md border border-rule bg-paper-subtle p-4"
              >
                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-xs font-medium text-ink">
                    Topic keywords (comma-separated, helps voice jump to this slide)
                  </label>
                  <Input
                    value={activeSlide.topicKeywords.join(", ")}
                    onChange={(e) =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        topicKeywords: e.target.value
                          .split(",")
                          .map((k) => k.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="pricing, metrics, roadmap"
                  />
                </div>
                <div className="space-y-1.5 text-left">
                  <label className="font-sans text-xs font-medium text-ink">
                    Speaker notes
                  </label>
                  <textarea
                    rows={3}
                    value={activeSlide.speakerNotes}
                    onChange={(e) =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        speakerNotes: e.target.value,
                      })
                    }
                    className="w-full rounded-md border border-rule bg-white p-3 font-sans text-sm focus:border-cobalt focus:outline-none"
                  />
                </div>
              </TabsContent>
            </Tabs>
          )}
        </section>

        {/* Pane 3: Linked Assets */}
        <aside className="rounded-lg border border-rule bg-white p-4 lg:col-span-3 space-y-5">
          {activeSlide && (
            <div className="rounded-md border border-rule bg-paper-subtle p-3.5 space-y-2 text-left">
              <label className="font-sans text-xs font-semibold text-ink">
                Asset linked to slide {activeSlide.code}
              </label>
              <Select
                value={activeSlide.linkedAssetId ?? "none"}
                onValueChange={(val) =>
                  updateSlide(activeDeck.id, activeSlide.id, {
                    linkedAssetId: val === "none" ? undefined : val,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {activeDeck.assets.map((asset) => (
                    <SelectItem key={asset.id} value={asset.id}>
                      {asset.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="font-sans text-xs text-ink-muted">
                Lets the assistant know which sheet or demo belongs to this
                slide.
              </p>
            </div>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-sans text-sm font-semibold text-ink">
                Deck assets ({activeDeck.assets.length})
              </span>

              <Dialog open={assetDialogOpen} onOpenChange={setAssetDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="default" size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    Add asset
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Add presentation asset</DialogTitle>
                    <DialogDescription>
                      Link a spreadsheet, demo, video, or external tab so you
                      can open it by voice.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleRegisterAsset} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5 text-left">
                        <label className="font-sans text-xs font-medium text-ink">
                          Short name
                        </label>
                        <Input
                          required
                          value={assetKey}
                          onChange={(e) => setAssetKey(e.target.value)}
                          placeholder="metrics"
                        />
                      </div>
                      <div className="space-y-1.5 text-left">
                        <label className="font-sans text-xs font-medium text-ink">
                          Type
                        </label>
                        <Select
                          value={assetKind}
                          onValueChange={(v) => setAssetKind(v as AssetKind)}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="spreadsheet">
                              Spreadsheet
                            </SelectItem>
                            <SelectItem value="demo">Live demo</SelectItem>
                            <SelectItem value="web-tab">External URL</SelectItem>
                            <SelectItem value="video">Video</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <label className="font-sans text-xs font-medium text-ink">
                        Display title
                      </label>
                      <Input
                        required
                        value={assetTitle}
                        onChange={(e) => setAssetTitle(e.target.value)}
                        placeholder="Q4 Operating Metrics"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5 text-left">
                        <label className="font-sans text-xs font-medium text-ink">
                          URL
                        </label>
                        <Input
                          value={assetUrl}
                          onChange={(e) => setAssetUrl(e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <div className="space-y-1.5 text-left">
                        <label className="font-sans text-xs font-medium text-ink">
                          How to open
                        </label>
                        <Select
                          value={assetOpenBehavior}
                          onValueChange={(v) =>
                            setAssetOpenBehavior(v as AssetOpenBehavior)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="overlay">
                              Inside this window
                            </SelectItem>
                            <SelectItem value="popup">
                              Separate browser tab
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <label className="font-sans text-xs font-medium text-ink">
                        Voice phrases (comma-separated)
                      </label>
                      <Input
                        value={assetAliases}
                        onChange={(e) => setAssetAliases(e.target.value)}
                        placeholder="metrics, the numbers, spreadsheet"
                      />
                    </div>

                    {assetKind === "spreadsheet" && (
                      <div className="space-y-1.5 text-left">
                        <label className="font-sans text-xs font-medium text-ink">
                          Optional CSV data (renders inline table)
                        </label>
                        <textarea
                          rows={3}
                          value={csvPaste}
                          onChange={(e) => setCsvPaste(e.target.value)}
                          placeholder={
                            "Metric,Q1,Q2,Q3,Q4\nARR,$400K,$800K,$1.4M,$2.2M"
                          }
                          className="w-full rounded-md border border-rule bg-white p-2 font-mono text-xs focus:border-cobalt focus:outline-none"
                        />
                      </div>
                    )}

                    <DialogFooter>
                      <Button type="submit" variant="default">
                        Save asset
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            {activeDeck.assets.length === 0 ? (
              <div className="rounded-md border border-dashed border-rule p-5 text-left font-sans text-xs text-ink-muted">
                No assets linked yet. Add a spreadsheet, demo, or external link
                to open it hands-free during your talk.
              </div>
            ) : (
              <div className="space-y-2">
                {activeDeck.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="rounded-md border border-rule p-3 text-left space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-sans text-xs font-semibold text-cobalt">
                        {asset.key}
                      </span>
                      <span className="rounded-sm bg-paper-subtle px-2 py-0.5 font-sans text-[11px] text-ink-muted">
                        {asset.kind}
                      </span>
                    </div>
                    <p className="font-display text-sm font-semibold text-ink">
                      {asset.title}
                    </p>
                    <p className="font-sans text-xs text-ink-muted">
                      Triggers: {asset.voiceAliases.join(", ")}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => setPreviewAssetId(asset.id)}
                      >
                        <Eye className="h-3 w-3" />
                        Preview
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto h-7 px-2 text-xs"
                        onClick={() => removeAsset(activeDeck.id, asset.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
