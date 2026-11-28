"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  Mic,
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
import { AssetOverlayDrawer } from "@/components/stage/asset-overlay-drawer";
import { usePodium } from "@/context/podium-context";
import {
  AssetKind,
  AssetOpenBehavior,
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
    bumpRouteTransition,
  } = usePodium();

  useEffect(() => {
    if (deckId && decks.some((d) => d.id === deckId)) {
      setActiveDeckId(deckId);
    }
  }, [deckId, decks, setActiveDeckId]);

  const [canvasView, setCanvasView] = useState<"2d" | "3d">("2d");
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const slideImageInputRef = useRef<HTMLInputElement>(null);

  // Asset Registration Modal State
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
    <main className="mx-auto max-w-[1520px] border-x border-b border-ink bg-white">
      {/* Top Studio Subheader: Editable Deck Title + Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink bg-paper-subtle px-6 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="bg-ink px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-white">
            STUDIO
          </span>
          <input
            type="text"
            value={activeDeck.title}
            onChange={(e) =>
              updateDeckMeta(activeDeck.id, { title: e.target.value })
            }
            aria-label="Deck title"
            className="border border-transparent bg-transparent px-2 py-1 font-display text-xl font-bold text-ink hover:border-rule-muted focus:border-cobalt focus:bg-white focus:outline-none"
          />
          <input
            type="text"
            value={activeDeck.occasion}
            onChange={(e) =>
              updateDeckMeta(activeDeck.id, { occasion: e.target.value })
            }
            aria-label="Deck context"
            className="border border-transparent bg-transparent px-2 py-1 font-mono text-xs text-ink-muted hover:border-rule-muted focus:border-cobalt focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <Dialog open={importModalOpen} onOpenChange={setImportModalOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Upload className="h-3.5 w-3.5" />
                Import Deck File
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Import Prebuilt Presentation</DialogTitle>
                <DialogDescription>
                  Upload `.md`, `.html`, `.json`, `.pdf`, or slide images into a
                  new workspace deck.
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
                className="cursor-pointer border border-dashed border-ink bg-paper-subtle p-6 text-center font-mono text-xs uppercase hover:border-cobalt hover:bg-white"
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
                Drop file(s) here or click to select
              </div>
            </DialogContent>
          </Dialog>

          <Button
            variant="default"
            size="sm"
            onClick={() => {
              bumpRouteTransition("PRESENT MODE · MIC ARMED");
              router.push(`/present/${activeDeck.id}`);
            }}
          >
            <Mic className="h-3.5 w-3.5" />
            Present from Slide {activeSlide?.code ?? "01"}
          </Button>
        </div>
      </div>

      {/* 3-PANE STUDIO LAYOUT: 3-COL FILMSTRIP | 6-COL CANVAS & EDITOR | 3-COL ASSET REGISTRY */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* PANE 1 (3 COLS): SLIDE SEQUENCE FILMSTRIP */}
        <aside className="border-b border-ink p-4 lg:col-span-3 lg:border-b-0 lg:border-r space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider">
              SLIDES ({activeDeck.slides.length})
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => addSlide(activeDeck.id)}
            >
              <Plus className="h-3.5 w-3.5" />
              Slide
            </Button>
          </div>

          <div className="divide-y divide-ink border border-ink">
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
                  className={`cursor-pointer p-3 text-left transition-colors ${
                    selected
                      ? "bg-ink text-white"
                      : "bg-white text-ink hover:bg-paper-subtle"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        selected ? "text-cobalt" : "text-ink-muted"
                      }`}
                    >
                      {slide.code} · {slide.section}
                    </span>
                    {linked && (
                      <span className="bg-cobalt px-1.5 py-0.5 font-mono text-[9px] uppercase text-white">
                        {linked.key}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 font-display text-sm font-semibold">
                    {slide.title}
                  </p>

                  {selected && (
                    <div
                      className="mt-3 flex items-center gap-1 border-t border-[#2E2E2E] pt-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSlide(activeDeck.id, slide.id, "up")}
                        className="border border-[#3E3E3E] p-1 hover:border-cobalt disabled:opacity-30"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeDeck.slides.length - 1}
                        onClick={() =>
                          moveSlide(activeDeck.id, slide.id, "down")
                        }
                        className="border border-[#3E3E3E] p-1 hover:border-cobalt disabled:opacity-30"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateSlide(activeDeck.id, slide.id)}
                        className="border border-[#3E3E3E] p-1 hover:border-cobalt"
                        title="Duplicate Slide"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      {activeDeck.slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteSlide(activeDeck.id, slide.id)}
                          className="ml-auto border border-[#3E3E3E] p-1 hover:bg-cobalt"
                          title="Delete Slide"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* PANE 2 (6 COLS): LIVE STAGE CANVAS + INLINE SLIDE AUTHORING FORM */}
        <section className="border-b border-ink p-6 lg:col-span-6 lg:border-b-0 lg:border-r space-y-6">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider">
              STAGE PREVIEW // SLIDE {activeSlide?.code}
            </span>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setCanvasView("2d")}
                className={`border border-ink px-3 py-1 font-mono text-xs uppercase ${
                  canvasView === "2d"
                    ? "bg-ink text-white"
                    : "bg-white text-ink hover:bg-paper-subtle"
                }`}
              >
                2D Slide Canvas
              </button>
              <button
                type="button"
                onClick={() => setCanvasView("3d")}
                className={`border-y border-r border-ink px-3 py-1 font-mono text-xs uppercase ${
                  canvasView === "3d"
                    ? "bg-cobalt text-white"
                    : "bg-white text-ink hover:bg-paper-subtle"
                }`}
              >
                3D Spatial Graph
              </button>
            </div>
          </div>

          {/* Live Stage Preview */}
          {previewAsset ? (
            <div className="min-h-[380px]">
              <AssetOverlayDrawer
                asset={previewAsset}
                onClose={() => setPreviewAssetId(null)}
              />
            </div>
          ) : canvasView === "3d" ? (
            <div className="h-[380px] border border-ink">
              <SpatialStageRig
                slides={activeDeck.slides}
                assets={activeDeck.assets}
                activeSlideIndex={currentSlideIndex}
                activeAssetId={previewAssetId}
                uploadSignal={uploadSignal}
                onSelectSlide={(idx) => setCurrentSlideIndex(idx)}
              />
            </div>
          ) : (
            activeSlide && (
              <div className="min-h-[380px]">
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

          {/* Direct Slide Content & Layout Editor */}
          {activeSlide && (
            <Tabs defaultValue="content" className="w-full">
              <TabsList>
                <TabsTrigger value="content">Slide Content</TabsTrigger>
                <TabsTrigger value="metrics">Callout Stats</TabsTrigger>
                <TabsTrigger value="notes">Notes & AI Context</TabsTrigger>
              </TabsList>

              <TabsContent
                value="content"
                className="space-y-4 border border-ink bg-paper-subtle p-4"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1 text-left">
                    <label className="font-mono text-[11px] uppercase">
                      Section Header
                    </label>
                    <Input
                      value={activeSlide.section}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          section: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1 text-left">
                    <label className="font-mono text-[11px] uppercase">
                      Slide Layout Type
                    </label>
                    <Select
                      value={activeSlide.layout}
                      onValueChange={(val) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          layout: val as SlideLayoutType,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cover">COVER / OPENING</SelectItem>
                        <SelectItem value="thesis">STANDARD BULLETS</SelectItem>
                        <SelectItem value="metrics-callout">
                          BULLETS + METRICS
                        </SelectItem>
                        <SelectItem value="html-artifact">
                          CUSTOM HTML ARTIFACT
                        </SelectItem>
                        <SelectItem value="image">IMAGE SLIDE</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1 text-left">
                  <label className="font-mono text-[11px] uppercase">
                    Headline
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

                <div className="space-y-1 text-left">
                  <label className="font-mono text-[11px] uppercase">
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
                  <div className="space-y-1 text-left">
                    <label className="font-mono text-[11px] uppercase">
                      HTML Artifact Markup
                    </label>
                    <textarea
                      rows={6}
                      value={activeSlide.htmlSnippet ?? ""}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          htmlSnippet: e.target.value,
                        })
                      }
                      className="w-full border border-ink bg-white p-3 font-mono text-xs focus:border-cobalt focus:outline-none"
                    />
                  </div>
                ) : activeSlide.layout === "image" ? (
                  <div className="space-y-2 text-left">
                    <label className="font-mono text-[11px] uppercase">
                      Image URL or Local File
                    </label>
                    <div className="flex gap-2">
                      <Input
                        value={activeSlide.imageUrl ?? ""}
                        onChange={(e) =>
                          updateSlide(activeDeck.id, activeSlide.id, {
                            imageUrl: e.target.value,
                          })
                        }
                        placeholder="https://... or upload image"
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
                  <div className="space-y-1 text-left">
                    <label className="font-mono text-[11px] uppercase">
                      Bullet Points (One per line)
                    </label>
                    <textarea
                      rows={4}
                      value={activeSlide.bullets.join("\n")}
                      onChange={(e) =>
                        updateSlide(activeDeck.id, activeSlide.id, {
                          bullets: e.target.value.split("\n"),
                        })
                      }
                      className="w-full border border-ink bg-white p-3 font-sans text-sm focus:border-cobalt focus:outline-none"
                    />
                  </div>
                )}
              </TabsContent>

              <TabsContent
                value="metrics"
                className="space-y-4 border border-ink bg-paper-subtle p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs uppercase">
                    SLIDE CALLOUT FIGURES (MAX 3)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(activeSlide.stats?.length ?? 0) >= 3}
                    onClick={() =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        stats: [
                          ...(activeSlide.stats ?? []),
                          { label: "METRIC", value: "100%", delta: "+10%" },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Stat
                  </Button>
                </div>

                {(activeSlide.stats ?? []).map((st, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <Input
                      className="col-span-4"
                      value={st.label}
                      placeholder="LABEL"
                      onChange={(e) => {
                        const next = [...(activeSlide.stats ?? [])];
                        next[idx] = { ...next[idx], label: e.target.value };
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    />
                    <Input
                      className="col-span-4"
                      value={st.value}
                      placeholder="VALUE"
                      onChange={(e) => {
                        const next = [...(activeSlide.stats ?? [])];
                        next[idx] = { ...next[idx], value: e.target.value };
                        updateSlide(activeDeck.id, activeSlide.id, { stats: next });
                      }}
                    />
                    <Input
                      className="col-span-3"
                      value={st.delta ?? ""}
                      placeholder="DELTA"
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
                className="space-y-4 border border-ink bg-paper-subtle p-4"
              >
                <div className="space-y-1 text-left">
                  <label className="font-mono text-[11px] uppercase">
                    Topic Keywords (Comma-separated — used by `go_to_slide` intent)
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
                    placeholder="pricing, unit economics, q4 roadmap"
                  />
                </div>
                <div className="space-y-1 text-left">
                  <label className="font-mono text-[11px] uppercase">
                    Presenter Speaker Notes (Visible in Present HUD)
                  </label>
                  <textarea
                    rows={3}
                    value={activeSlide.speakerNotes}
                    onChange={(e) =>
                      updateSlide(activeDeck.id, activeSlide.id, {
                        speakerNotes: e.target.value,
                      })
                    }
                    className="w-full border border-ink bg-white p-3 font-sans text-sm focus:border-cobalt focus:outline-none"
                  />
                </div>
              </TabsContent>
            </Tabs>
          )}
        </section>

        {/* PANE 3 (3 COLS): SLIDE CUE BINDING & DECK ASSET REGISTRY */}
        <aside className="p-4 lg:col-span-3 space-y-6">
          {/* Active Slide Asset Binding */}
          {activeSlide && (
            <div className="border border-ink bg-paper-subtle p-4 space-y-3 text-left">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink">
                SLIDE {activeSlide.code} BOUND ASSET
              </span>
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
                  <SelectItem value="none">NONE — SLIDE ONLY</SelectItem>
                  {activeDeck.assets.map((asset) => (
                    <SelectItem key={asset.id} value={asset.id}>
                      {asset.key.toUpperCase()} ({asset.kind})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="font-sans text-xs text-ink-muted">
                Gives the AI agent slide-local context when resolving spoken
                references like &ldquo;open the sheet&rdquo; or &ldquo;run the
                demo&rdquo;.
              </p>
            </div>
          )}

          {/* Deck-Wide Asset & Browser Tab Registry */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider">
                ASSETS & TABS ({activeDeck.assets.length})
              </span>

              <Dialog open={assetDialogOpen} onOpenChange={setAssetDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="default" size="sm">
                    <Plus className="h-3.5 w-3.5" />
                    Register
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Register Presentation Asset</DialogTitle>
                    <DialogDescription>
                      Map a spreadsheet, live demo URL, video, or external tab to
                      natural spoken aliases.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleRegisterAsset} className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1 text-left">
                        <label className="font-mono text-[11px] uppercase">
                          Asset Key
                        </label>
                        <Input
                          required
                          value={assetKey}
                          onChange={(e) => setAssetKey(e.target.value)}
                          placeholder="metrics"
                        />
                      </div>
                      <div className="space-y-1 text-left">
                        <label className="font-mono text-[11px] uppercase">
                          Asset Type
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
                              SPREADSHEET
                            </SelectItem>
                            <SelectItem value="demo">LIVE DEMO</SelectItem>
                            <SelectItem value="web-tab">EXTERNAL URL</SelectItem>
                            <SelectItem value="video">VIDEO FILE</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1 text-left">
                      <label className="font-mono text-[11px] uppercase">
                        Display Title
                      </label>
                      <Input
                        required
                        value={assetTitle}
                        onChange={(e) => setAssetTitle(e.target.value)}
                        placeholder="Q4 Cohort Spreadsheet"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1 text-left">
                        <label className="font-mono text-[11px] uppercase">
                          Target URL
                        </label>
                        <Input
                          value={assetUrl}
                          onChange={(e) => setAssetUrl(e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <div className="space-y-1 text-left">
                        <label className="font-mono text-[11px] uppercase">
                          Window Mode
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
                              IN-APP OVERLAY
                            </SelectItem>
                            <SelectItem value="popup">
                              CONTROLLED POPUP TAB
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1 text-left">
                      <label className="font-mono text-[11px] uppercase">
                        Spoken Trigger Phrases (Comma-separated)
                      </label>
                      <Input
                        value={assetAliases}
                        onChange={(e) => setAssetAliases(e.target.value)}
                        placeholder="metrics, the numbers, cohort sheet"
                      />
                    </div>

                    {assetKind === "spreadsheet" && (
                      <div className="space-y-1 text-left">
                        <label className="font-mono text-[11px] uppercase">
                          Optional CSV Data (Renders native in-stage table)
                        </label>
                        <textarea
                          rows={3}
                          value={csvPaste}
                          onChange={(e) => setCsvPaste(e.target.value)}
                          placeholder={
                            "Metric,Q1,Q2,Q3,Q4\nARR,$400K,$800K,$1.4M,$2.2M"
                          }
                          className="w-full border border-ink bg-white p-2 font-mono text-xs focus:border-cobalt focus:outline-none"
                        />
                      </div>
                    )}

                    <DialogFooter>
                      <Button type="submit" variant="default">
                        Save Asset
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            {activeDeck.assets.length === 0 ? (
              <div className="border border-dashed border-ink p-6 text-left font-sans text-xs text-ink-muted">
                No assets registered for this deck yet. Click{" "}
                <strong>Register</strong> to bind a Google Sheet, localhost demo,
                or external browser tab.
              </div>
            ) : (
              <div className="divide-y divide-ink border border-ink">
                {activeDeck.assets.map((asset) => (
                  <div key={asset.id} className="p-3 text-left space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-cobalt">
                        {asset.key}
                      </span>
                      <span className="border border-rule-muted px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink-muted">
                        {asset.openBehavior}
                      </span>
                    </div>
                    <p className="font-display text-sm font-semibold text-ink">
                      {asset.title}
                    </p>
                    <p className="font-mono text-[10px] text-ink-muted">
                      Aliases: {asset.voiceAliases.join(", ")}
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => setPreviewAssetId(asset.id)}
                      >
                        <Eye className="h-3 w-3" />
                        Preview
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto h-7 px-2 text-[10px]"
                        onClick={() => removeAsset(activeDeck.id, asset.id)}
                      >
                        <Trash2 className="h-3 w-3" />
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
