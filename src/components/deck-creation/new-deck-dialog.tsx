"use client";

import React, { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  Loader2,
  Plus,
  Sparkles,
  Table2,
  Image as ImageIcon,
  Upload,
  X,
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
import { usePodium } from "@/context/podium-context";
import { parseFilesIntoDeck } from "@/lib/deck-importer";
import type { PitchDeck } from "@/lib/pitch-data";
import {
  BUILDER_ACCEPT,
  type SourceFile,
  type SourceFileRole,
  formatBytes,
  getDeckGenerator,
  metricsAssets,
  readSourceFile,
  releaseSourceFile,
  withRole,
} from "@/lib/deck-builder";
import { FileDropZone } from "./file-drop-zone";

type Mode = "choose" | "import" | "build" | "done";

const IMPORT_ACCEPT = ".md,.txt,.html,.htm,.json,.pdf,image/*";
const METRICS_ACCEPT = ".csv,.tsv";

const textareaClass =
  "flex w-full rounded-md border border-rule bg-white px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:border-cobalt focus-visible:ring-1 focus-visible:ring-cobalt";

const labelClass = "font-sans text-sm font-medium text-ink";

const ROLE_META: Record<SourceFileRole, { label: string; icon: React.ElementType }> = {
  metrics: { label: "Metrics", icon: Table2 },
  context: { label: "Context", icon: FileText },
  media: { label: "Image", icon: ImageIcon },
};

/** `trigger`: a custom element that opens the dialog (the decks grid uses a tile); defaults to a button. */
export function NewDeckDialog({ trigger }: { trigger?: React.ReactElement } = {}) {
  const router = useRouter();
  const { importDeck, createDeck } = usePodium();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("choose");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ deck: PitchDeck; warnings: string[] } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Import mode
  const [slideFiles, setSlideFiles] = useState<File[]>([]);
  const [importMetrics, setImportMetrics] = useState<SourceFile[]>([]);

  // Build mode
  const [title, setTitle] = useState("");
  const [occasion, setOccasion] = useState("");
  const [audience, setAudience] = useState("");
  const [goal, setGoal] = useState("");
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [sources, setSources] = useState<SourceFile[]>([]);

  /** keepBlobs: a deck was created, and its image slides still use the files' blob URLs. */
  const reset = (keepBlobs: boolean) => {
    abortRef.current?.abort();
    abortRef.current = null;
    if (!keepBlobs) sources.forEach(releaseSourceFile);
    setMode("choose");
    setBusy(false);
    setError(null);
    setResult(null);
    setSlideFiles([]);
    setImportMetrics([]);
    setTitle("");
    setOccasion("");
    setAudience("");
    setGoal("");
    setDuration("");
    setNotes("");
    setSources([]);
  };

  const finish = (deck: PitchDeck, warnings: string[]) => {
    const saved = importDeck(deck);
    setBusy(false);
    if (warnings.length === 0) {
      setOpen(false);
      reset(true);
      router.push(`/studio/${saved.id}`);
    } else {
      setResult({ deck: saved, warnings });
      setMode("done");
    }
  };

  const addSources = async (files: File[]) => {
    const read = await Promise.all(files.map((f) => readSourceFile(f)));
    setSources((prev) => [...prev, ...read]);
  };

  const addImportMetrics = async (files: File[]) => {
    const read = await Promise.all(files.map((f) => readSourceFile(f, "metrics")));
    setImportMetrics((prev) => [...prev, ...read]);
  };

  const runImport = () => {
    if (slideFiles.length === 0) return;
    setBusy(true);
    setError(null);

    const warnings: string[] = [];
    let files = slideFiles;
    const allImages = files.every((f) => f.type.startsWith("image/"));
    if (files.length > 1 && !allImages) {
      warnings.push(
        `Only ${files[0].name} was imported. Drop one deck file, or several slide images.`
      );
      files = [files[0]];
    }
    const usableMetrics = importMetrics.filter((m) => m.table && m.table.rows.length > 0);
    for (const m of importMetrics) {
      if (!usableMetrics.includes(m)) warnings.push(`${m.name}: no table rows found, so it was skipped.`);
    }

    parseFilesIntoDeck(files, (parsed) => {
      const taken = new Set(parsed.assets.map((a) => a.key));
      const extra = metricsAssets(usableMetrics, parsed.id).filter((a) => !taken.has(a.key));
      finish({ ...parsed, assets: [...parsed.assets, ...extra] }, warnings);
    });
  };

  const runBuild = async () => {
    setBusy(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const generator = getDeckGenerator();
      const minutes = Number(duration);
      const { deck, warnings } = await generator.generate(
        {
          title: title.trim(),
          occasion: occasion.trim(),
          audience: audience.trim(),
          goal: goal.trim(),
          durationMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : undefined,
          notes,
          files: sources,
        },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      finish(deck, warnings);
    } catch (e) {
      if (controller.signal.aborted) return;
      setBusy(false);
      setError(e instanceof Error ? e.message : "Something went wrong while building the deck.");
    }
  };

  const setRole = (id: string, role: SourceFileRole) =>
    setSources((prev) => prev.map((s) => (s.id === id ? withRole(s, role) : s)));

  const removeSource = (id: string) =>
    setSources((prev) => {
      const gone = prev.find((s) => s.id === id);
      if (gone) releaseSourceFile(gone);
      return prev.filter((s) => s.id !== id);
    });

  const generator = getDeckGenerator();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset(result !== null);
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="default">
            <Plus className="h-4 w-4" />
            New presentation
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        {mode === "choose" && (
          <>
            <DialogHeader>
              <DialogTitle>New presentation</DialogTitle>
              <DialogDescription>
                Bring slides you already have, or give us your pitch materials and we&apos;ll
                draft the deck.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <ModeCard
                icon={Upload}
                title="Import my slides"
                body="Upload a deck you already made: Markdown, HTML, JSON, PDF or slide images. Optionally attach metrics sheets."
                onClick={() => setMode("import")}
              />
              <ModeCard
                icon={Sparkles}
                title="Build with Decklin"
                body="Describe your pitch and drop in metrics (CSV) and context (Markdown, notes). We draft the slides, then you edit them in Studio."
                onClick={() => setMode("build")}
              />
            </div>
            <DialogFooter className="justify-start pt-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const blank = createDeck();
                  setOpen(false);
                  reset(false);
                  router.push(`/studio/${blank.id}`);
                }}
              >
                Or start from a blank deck
              </Button>
            </DialogFooter>
          </>
        )}

        {mode === "import" && (
          <>
            <PanelHeader
              title="Import my slides"
              description="Drop one deck file, or several slide images in order."
              onBack={() => setMode("choose")}
            />
            <div className="space-y-4">
              <FileDropZone
                accept={IMPORT_ACCEPT}
                label="Drop slides or click to browse"
                hint="Markdown (--- between slides), HTML <section> slides, JSON, PDF, or images."
                onFiles={(files) => setSlideFiles(files)}
                disabled={busy}
              />
              {slideFiles.length > 0 && (
                <FileList
                  items={slideFiles.map((f, i) => ({
                    id: `${f.name}-${i}`,
                    name: f.name,
                    size: f.size,
                  }))}
                  onRemove={(id) =>
                    setSlideFiles((prev) => prev.filter((f, i) => `${f.name}-${i}` !== id))
                  }
                />
              )}

              <div className="space-y-2 border-t border-rule pt-4">
                <div className={labelClass}>Metrics sheets (optional)</div>
                <FileDropZone
                  accept={METRICS_ACCEPT}
                  label="Add metrics CSV"
                  hint='Each sheet becomes an asset you can open by voice, e.g. "pull up the metrics".'
                  onFiles={addImportMetrics}
                  disabled={busy}
                />
                {importMetrics.length > 0 && (
                  <FileList
                    items={importMetrics.map((m) => ({
                      id: m.id,
                      name: m.name,
                      size: m.size,
                      detail: m.table ? `${m.table.rows.length} rows` : undefined,
                    }))}
                    onRemove={(id) => setImportMetrics((prev) => prev.filter((m) => m.id !== id))}
                  />
                )}
              </div>
            </div>
            <DialogFooter>
              <Button onClick={runImport} disabled={busy || slideFiles.length === 0}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Import & open Studio
              </Button>
            </DialogFooter>
          </>
        )}

        {mode === "build" && (
          <>
            <PanelHeader
              title="Build with Decklin"
              description="Tell us about the pitch. Every field is optional, and you can edit everything afterward."
              onBack={() => setMode("choose")}
            />
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void runBuild();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Title">
                  <Input
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Seed round pitch"
                  />
                </Field>
                <Field label="Occasion">
                  <Input
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                    placeholder="Demo day · in person"
                  />
                </Field>
                <Field label="Audience">
                  <Input
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    placeholder="Seed investors, technical judges"
                  />
                </Field>
                <Field label="Length (minutes)">
                  <Input
                    type="number"
                    min={1}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder="5"
                  />
                </Field>
              </div>
              <Field label="What should the audience walk away with?">
                <Input
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Presenting is easier when the screen follows your voice."
                />
              </Field>
              <Field label="Notes about the pitch">
                <textarea
                  className={textareaClass}
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Problem, product, traction, ask: anything you'd say in the talk."
                />
              </Field>

              <div className="space-y-2 border-t border-rule pt-4">
                <div className={labelClass}>Metrics & context files</div>
                <FileDropZone
                  accept={BUILDER_ACCEPT}
                  label="Drop files or click to browse"
                  hint="CSV/TSV become metrics sheets. Markdown (## headings become slides) and text become context. Images become slides."
                  onFiles={addSources}
                  disabled={busy}
                />
                {sources.length > 0 && (
                  <ul className="divide-y divide-rule rounded-md border border-rule">
                    {sources.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-sans text-sm text-ink">{s.name}</div>
                          <div className="font-sans text-xs text-ink-muted">
                            {formatBytes(s.size)}
                            {s.table && ` · ${s.table.rows.length} rows`}
                            {s.unreadableReason && ` · ${s.unreadableReason}`}
                          </div>
                        </div>
                        <RoleToggle
                          value={s.role}
                          isImage={s.mimeType.startsWith("image/")}
                          onChange={(role) => setRole(s.id, role)}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remove ${s.name}`}
                          onClick={() => removeSource(s.id)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {error && (
                <p className="rounded-md border border-rule bg-paper-subtle px-3 py-2 font-sans text-sm text-ink">
                  {error}
                </p>
              )}

              <DialogFooter className="items-center justify-between">
                <span className="font-sans text-xs text-ink-muted">
                  {generator.label}: {generator.description}
                </span>
                <Button type="submit" disabled={busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Draft my deck
                </Button>
              </DialogFooter>
            </form>
          </>
        )}

        {mode === "done" && result && (
          <>
            <DialogHeader>
              <DialogTitle>{result.deck.title} is ready</DialogTitle>
              <DialogDescription>
                {result.deck.slides.length} slides · {result.deck.assets.length} assets. A few
                things to check:
              </DialogDescription>
            </DialogHeader>
            <ul className="list-disc space-y-1 pl-5 font-sans text-sm text-ink">
              {result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            <DialogFooter>
              <Button
                onClick={() => {
                  const id = result.deck.id;
                  setOpen(false);
                  reset(true);
                  router.push(`/studio/${id}`);
                }}
              >
                Open in Studio
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ModeCard({
  icon: Icon,
  title,
  body,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  body: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col gap-2 rounded-lg border border-rule bg-white p-5 text-left transition-colors hover:border-cobalt hover:bg-cobalt-soft/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
    >
      <Icon className="h-5 w-5 text-cobalt" />
      <span className="font-display text-base font-semibold text-ink">{title}</span>
      <span className="font-sans text-sm text-ink-muted">{body}</span>
    </button>
  );
}

function PanelHeader({
  title,
  description,
  onBack,
}: {
  title: string;
  description: string;
  onBack: () => void;
}) {
  return (
    <DialogHeader>
      <button
        type="button"
        onClick={onBack}
        className="inline-flex w-fit items-center gap-1 font-sans text-xs text-ink-muted hover:text-cobalt"
      >
        <ArrowLeft className="h-3 w-3" /> Back
      </button>
      <DialogTitle>{title}</DialogTitle>
      <DialogDescription>{description}</DialogDescription>
    </DialogHeader>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-left">
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

function FileList({
  items,
  onRemove,
}: {
  items: { id: string; name: string; size: number; detail?: string }[];
  onRemove: (id: string) => void;
}) {
  return (
    <ul className="divide-y divide-rule rounded-md border border-rule">
      {items.map((it) => (
        <li key={it.id} className="flex items-center gap-3 px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate font-sans text-sm text-ink">{it.name}</div>
            <div className="font-sans text-xs text-ink-muted">
              {formatBytes(it.size)}
              {it.detail && ` · ${it.detail}`}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Remove ${it.name}`}
            onClick={() => onRemove(it.id)}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function RoleToggle({
  value,
  isImage,
  onChange,
}: {
  value: SourceFileRole;
  isImage: boolean;
  onChange: (role: SourceFileRole) => void;
}) {
  const roles: SourceFileRole[] = isImage ? ["media"] : ["metrics", "context"];
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-rule" role="group" aria-label="File role">
      {roles.map((r) => {
        const { label, icon: Icon } = ROLE_META[r];
        const active = r === value;
        return (
          <button
            key={r}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(r)}
            className={`inline-flex h-7 items-center gap-1 border-r border-rule px-2 font-sans text-xs last:border-r-0 ${
              active ? "bg-cobalt text-white" : "bg-white text-ink hover:bg-paper-subtle"
            }`}
          >
            <Icon className="h-3 w-3" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
