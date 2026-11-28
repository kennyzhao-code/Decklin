"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DECKLIN_PITCH_DECK, DECKLIN_PITCH_REVISION } from "@/lib/decklin-pitch";
import {
  CueTranscriptEntry,
  PitchAsset,
  PitchDeck,
  PitchSlide,
  STARTER_DECKS,
  EXAMPLE_DECK,
  createBlankDeck,
  reindexSlides,
} from "@/lib/pitch-data";

const STORAGE_KEY = "decklin.workspace.decks.v1";
const EXAMPLE_SEEDED_KEY = "decklin.example-deck.seeded.v1";
const PITCH_SEEDED_KEY = "decklin.pitch-deck.seeded.v2"; // v1 could be set without the deck being saved
const PITCH_REVISION_KEY = "decklin.pitch-deck.revision";

interface UndoSnapshot {
  slideIndex: number;
  activeAssetId: string | null;
  demoPlaying: boolean;
}

export interface StageStatePayload {
  deckId: string;
  deckTitle: string;
  micListening: boolean;
  currentSlideIndex: number;
  totalSlides: number;
  currentSlide: {
    code: string;
    section: string;
    title: string;
    topicKeywords: string[];
    linkedAssetId?: string;
  } | null;
  activeAsset: {
    id: string;
    key: string;
    title: string;
    kind: string;
    openBehavior: string;
  } | null;
  slides: { index: number; code: string; section: string; title: string; keywords: string[] }[];
  registeredAssets: { id: string; key: string; title: string; aliases: string[]; kind: string }[];
}

interface PodiumContextValue {
  decks: PitchDeck[];
  activeDeckId: string;
  activeDeck: PitchDeck;
  setActiveDeckId: (id: string) => void;
  // Deck CRUD
  createDeck: (title?: string, occasion?: string) => PitchDeck;
  importDeck: (deck: PitchDeck) => PitchDeck;
  updateDeckMeta: (deckId: string, patch: Partial<Pick<PitchDeck, "title" | "occasion">>) => void;
  deleteDeck: (deckId: string) => void;
  duplicateDeck: (deckId: string) => PitchDeck | null;
  /** Put the built-in pitch deck back as shipped (its practice-slide mistakes return). */
  resetPitchDeck: () => void;
  // Slide CRUD
  currentSlideIndex: number;
  setCurrentSlideIndex: (idx: number) => void;
  addSlide: (deckId: string, partial?: Partial<PitchSlide>) => void;
  updateSlide: (deckId: string, slideId: string, patch: Partial<PitchSlide>) => void;
  moveSlide: (deckId: string, slideId: string, direction: "up" | "down") => void;
  duplicateSlide: (deckId: string, slideId: string) => void;
  deleteSlide: (deckId: string, slideId: string) => void;
  // Asset CRUD
  addAsset: (deckId: string, asset: Omit<PitchAsset, "id">) => void;
  updateAsset: (deckId: string, assetId: string, patch: Partial<PitchAsset>) => void;
  removeAsset: (deckId: string, assetId: string) => void;
  // Three.js upload animation trigger
  uploadSignal: number;
  // Live Present Mode & MCP Stage Tools
  micListening: boolean;
  setMicListening: (armed: boolean) => void;
  activeAssetId: string | null;
  demoPlaying: boolean;
  setDemoPlaying: (playing: boolean) => void;
  popupWindowOpen: boolean;
  nextSlide: (utterance?: string) => void;
  prevSlide: (utterance?: string) => void;
  goToSlide: (indexOrTopic: number | string, utterance?: string) => void;
  openAsset: (keyOrAliasOrId: string, utterance?: string) => void;
  closeAsset: (utterance?: string) => void;
  playDemo: (keyOrAlias?: string, utterance?: string) => void;
  undoLastAction: () => void;
  canUndo: boolean;
  getStateSnapshot: () => StageStatePayload;
  interpretNaturalUtterance: (utterance: string, options?: { allowEdits?: boolean }) => void;
  transcriptLog: CueTranscriptEntry[];
  lastCue: CueTranscriptEntry | null;
}

const PodiumContext = createContext<PodiumContextValue | null>(null);

function stampTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function PodiumProvider({ children }: { children: React.ReactNode }) {
  const [decks, setDecks] = useState<PitchDeck[]>(STARTER_DECKS);
  const [hydrated, setHydrated] = useState(false);
  const [activeDeckId, setActiveDeckIdState] = useState<string>(STARTER_DECKS[0].id);
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0);
  const [activeAssetId, setActiveAssetId] = useState<string | null>(null);
  const [demoPlaying, setDemoPlaying] = useState<boolean>(false);
  const [micListening, setMicListening] = useState<boolean>(false);
  const [uploadSignal, setUploadSignal] = useState<number>(0);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [popupWindowOpen, setPopupWindowOpen] = useState<boolean>(false);
  const popupRef = useRef<Window | null>(null);

  const [transcriptLog, setTranscriptLog] = useState<CueTranscriptEntry[]>([]);

  // Hydrate decks from localStorage
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Browsers that saved decks before the example pitch existed get it once. Recorded in
          // EXAMPLE_SEEDED_KEY, so deleting it later sticks.
          let next = parsed as PitchDeck[];
          if (!window.localStorage.getItem(EXAMPLE_SEEDED_KEY)) {
            if (!next.some((d) => d.id === EXAMPLE_DECK.id)) next = [EXAMPLE_DECK, ...next];
            window.localStorage.setItem(EXAMPLE_SEEDED_KEY, "1");
          }
          // Same for Decklin's own 60-second pitch deck (listed first).
          if (!window.localStorage.getItem(PITCH_SEEDED_KEY)) {
            if (!next.some((d) => d.id === DECKLIN_PITCH_DECK.id)) next = [DECKLIN_PITCH_DECK, ...next];
            window.localStorage.setItem(PITCH_SEEDED_KEY, "1");
          }
          // A newer version of that deck in code replaces the saved copy (see DECKLIN_PITCH_REVISION).
          if (Number(window.localStorage.getItem(PITCH_REVISION_KEY) ?? 0) < DECKLIN_PITCH_REVISION) {
            next = next.map((d) => (d.id === DECKLIN_PITCH_DECK.id ? DECKLIN_PITCH_DECK : d));
            window.localStorage.setItem(PITCH_REVISION_KEY, String(DECKLIN_PITCH_REVISION));
          }
          // Save the seeded list right away: React runs this effect twice in development, and the
          // second run must see the added decks, not the old list with the "seeded" flags set.
          if (next !== parsed) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          setDecks(next);
          setActiveDeckIdState(next[0].id);
        }
      }
    } catch {
      // ignore malformed storage
    }
    setHydrated(true);
  }, []);

  // Persist decks to localStorage
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(decks));
    } catch {
      // ignore quota errors
    }
  }, [decks, hydrated]);

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) ?? decks[0] ?? createBlankDeck(),
    [decks, activeDeckId]
  );

  const setActiveDeckId = useCallback((id: string) => {
    setActiveDeckIdState(id);
    setCurrentSlideIndex(0);
    setActiveAssetId(null);
    setDemoPlaying(false);
    setUndoStack([]);
  }, []);

  const appendCue = useCallback(
    (utterance: string, toolCall: string, canUndo = true) => {
      setTranscriptLog((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: stampTime(),
          utterance,
          toolCall,
          canUndo,
        },
        ...prev.slice(0, 29),
      ]);
    },
    []
  );

  const pushSnapshot = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-19),
      {
        slideIndex: currentSlideIndex,
        activeAssetId,
        demoPlaying,
      },
    ]);
  }, [currentSlideIndex, activeAssetId, demoPlaying]);

  const closePopupIfOpen = useCallback(() => {
    if (popupRef.current && !popupRef.current.closed) {
      popupRef.current.close();
    }
    popupRef.current = null;
    setPopupWindowOpen(false);
  }, []);

  // Deck CRUD
  const createDeck = useCallback((title?: string, occasion?: string) => {
    const fresh = createBlankDeck(title, occasion);
    setDecks((prev) => [fresh, ...prev]);
    setActiveDeckIdState(fresh.id);
    setCurrentSlideIndex(0);
    setActiveAssetId(null);
    return fresh;
  }, []);

  const importDeck = useCallback((incoming: PitchDeck) => {
    const normalized: PitchDeck = {
      ...incoming,
      slides: reindexSlides(incoming.slides),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setDecks((prev) => [normalized, ...prev]);
    setActiveDeckIdState(normalized.id);
    setCurrentSlideIndex(0);
    setActiveAssetId(null);
    setUploadSignal((s) => s + 1);
    return normalized;
  }, []);

  const updateDeckMeta = useCallback(
    (deckId: string, patch: Partial<Pick<PitchDeck, "title" | "occasion">>) => {
      setDecks((prev) =>
        prev.map((d) =>
          d.id === deckId
            ? { ...d, ...patch, updatedAt: new Date().toISOString().slice(0, 10) }
            : d
        )
      );
    },
    []
  );

  const deleteDeck = useCallback(
    (deckId: string) => {
      setDecks((prev) => {
        const remaining = prev.filter((d) => d.id !== deckId);
        const safe = remaining.length > 0 ? remaining : [createBlankDeck()];
        if (activeDeckId === deckId) {
          setActiveDeckIdState(safe[0].id);
          setCurrentSlideIndex(0);
        }
        return safe;
      });
    },
    [activeDeckId]
  );

  const resetPitchDeck = useCallback(() => {
    setDecks((prev) => prev.map((d) => (d.id === DECKLIN_PITCH_DECK.id ? DECKLIN_PITCH_DECK : d)));
  }, []);

  const duplicateDeck = useCallback(
    (deckId: string) => {
      const source = decks.find((d) => d.id === deckId);
      if (!source) return null;
      const copyId = `deck-${Date.now().toString(36)}`;
      const copy: PitchDeck = {
        ...source,
        id: copyId,
        title: `${source.title} (Copy)`,
        updatedAt: new Date().toISOString().slice(0, 10),
        slides: source.slides.map((s, idx) => ({
          ...s,
          id: `${copyId}-s${idx}`,
        })),
      };
      setDecks((prev) => [copy, ...prev]);
      return copy;
    },
    [decks]
  );

  // Slide CRUD
  const addSlide = useCallback(
    (deckId: string, partial?: Partial<PitchSlide>) => {
      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const idx = d.slides.length;
          const newSlide: PitchSlide = {
            id: `slide-${Date.now().toString(36)}-${idx}`,
            index: idx,
            code: String(idx + 1).padStart(2, "0"),
            section: partial?.section ?? `SLIDE ${idx + 1}`,
            title: partial?.title ?? "Untitled Slide",
            subtitle: partial?.subtitle ?? "Click any field in the editor to customize.",
            bullets: partial?.bullets ?? ["Add key point here"],
            stats: partial?.stats ?? [],
            speakerNotes: partial?.speakerNotes ?? "",
            topicKeywords: partial?.topicKeywords ?? [],
            linkedAssetId: partial?.linkedAssetId,
            layout: partial?.layout ?? "thesis",
            imageUrl: partial?.imageUrl,
            htmlSnippet: partial?.htmlSnippet,
            elements: partial?.elements,
            background: partial?.background,
          };
          const nextSlides = reindexSlides([...d.slides, newSlide]);
          setCurrentSlideIndex(nextSlides.length - 1);
          return {
            ...d,
            updatedAt: new Date().toISOString().slice(0, 10),
            slides: nextSlides,
          };
        })
      );
    },
    []
  );

  const updateSlide = useCallback(
    (deckId: string, slideId: string, patch: Partial<PitchSlide>) => {
      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          return {
            ...d,
            updatedAt: new Date().toISOString().slice(0, 10),
            slides: d.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s)),
          };
        })
      );
    },
    []
  );

  const moveSlide = useCallback(
    (deckId: string, slideId: string, direction: "up" | "down") => {
      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== deckId) return d;
          const idx = d.slides.findIndex((s) => s.id === slideId);
          if (idx === -1) return d;
          const targetIdx = direction === "up" ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= d.slides.length) return d;
          const copy = [...d.slides];
          const [moved] = copy.splice(idx, 1);
          copy.splice(targetIdx, 0, moved);
          setCurrentSlideIndex(targetIdx);
          return {
            ...d,
            updatedAt: new Date().toISOString().slice(0, 10),
            slides: reindexSlides(copy),
          };
        })
      );
    },
    []
  );

  const duplicateSlide = useCallback((deckId: string, slideId: string) => {
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== deckId) return d;
        const idx = d.slides.findIndex((s) => s.id === slideId);
        if (idx === -1) return d;
        const orig = d.slides[idx];
        const clone: PitchSlide = {
          ...orig,
          id: `slide-${Date.now().toString(36)}`,
          title: `${orig.title} (Copy)`,
        };
        const copy = [...d.slides];
        copy.splice(idx + 1, 0, clone);
        setCurrentSlideIndex(idx + 1);
        return {
          ...d,
          updatedAt: new Date().toISOString().slice(0, 10),
          slides: reindexSlides(copy),
        };
      })
    );
  }, []);

  const deleteSlide = useCallback((deckId: string, slideId: string) => {
    setDecks((prev) =>
      prev.map((d) => {
        if (d.id !== deckId || d.slides.length <= 1) return d;
        const filtered = reindexSlides(d.slides.filter((s) => s.id !== slideId));
        setCurrentSlideIndex((curr) => Math.min(curr, filtered.length - 1));
        return {
          ...d,
          updatedAt: new Date().toISOString().slice(0, 10),
          slides: filtered,
        };
      })
    );
  }, []);

  // Asset CRUD
  const addAsset = useCallback((deckId: string, asset: Omit<PitchAsset, "id">) => {
    const created: PitchAsset = {
      ...asset,
      id: `asset-${Date.now().toString(36)}`,
    };
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deckId
          ? {
              ...d,
              updatedAt: new Date().toISOString().slice(0, 10),
              assets: [...d.assets, created],
            }
          : d
      )
    );
  }, []);

  const updateAsset = useCallback(
    (deckId: string, assetId: string, patch: Partial<PitchAsset>) => {
      setDecks((prev) =>
        prev.map((d) =>
          d.id === deckId
            ? {
                ...d,
                updatedAt: new Date().toISOString().slice(0, 10),
                assets: d.assets.map((a) =>
                  a.id === assetId ? { ...a, ...patch } : a
                ),
              }
            : d
        )
      );
    },
    []
  );

  const removeAsset = useCallback((deckId: string, assetId: string) => {
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deckId
          ? {
              ...d,
              assets: d.assets.filter((a) => a.id !== assetId),
              slides: d.slides.map((s) =>
                s.linkedAssetId === assetId ? { ...s, linkedAssetId: undefined } : s
              ),
            }
          : d
      )
    );
    setActiveAssetId((curr) => (curr === assetId ? null : curr));
  }, []);

  // Stage & MCP Tools
  const nextSlide = useCallback(
    (utterance = "Next slide") => {
      pushSnapshot();
      closePopupIfOpen();
      setActiveAssetId(null);
      setDemoPlaying(false);
      setCurrentSlideIndex((prev) => {
        const next = Math.min(prev + 1, activeDeck.slides.length - 1);
        appendCue(utterance, `next_slide() -> ${next + 1}`);
        return next;
      });
    },
    [activeDeck.slides.length, appendCue, closePopupIfOpen, pushSnapshot]
  );

  const prevSlide = useCallback(
    (utterance = "Previous slide") => {
      pushSnapshot();
      closePopupIfOpen();
      setActiveAssetId(null);
      setDemoPlaying(false);
      setCurrentSlideIndex((prev) => {
        const next = Math.max(prev - 1, 0);
        appendCue(utterance, `prev_slide() -> ${next + 1}`);
        return next;
      });
    },
    [appendCue, closePopupIfOpen, pushSnapshot]
  );

  const goToSlide = useCallback(
    (indexOrTopic: number | string, utterance?: string) => {
      let targetIdx = 0;
      if (typeof indexOrTopic === "number") {
        targetIdx = Math.max(0, Math.min(indexOrTopic, activeDeck.slides.length - 1));
      } else {
        const q = indexOrTopic.toLowerCase().trim();
        const asNum = parseInt(q, 10);
        if (!Number.isNaN(asNum) && asNum >= 1 && asNum <= activeDeck.slides.length) {
          targetIdx = asNum - 1;
        } else {
          const found = activeDeck.slides.findIndex(
            (s) =>
              s.section.toLowerCase().includes(q) ||
              s.title.toLowerCase().includes(q) ||
              s.topicKeywords.some((k) => q.includes(k.toLowerCase()) || k.toLowerCase().includes(q))
          );
          targetIdx = found >= 0 ? found : currentSlideIndex;
        }
      }
      pushSnapshot();
      closePopupIfOpen();
      setActiveAssetId(null);
      setDemoPlaying(false);
      setCurrentSlideIndex(targetIdx);
      appendCue(
        utterance ?? `Go to slide ${targetIdx + 1}`,
        `go_to_slide(${targetIdx + 1})`
      );
    },
    [activeDeck.slides, appendCue, closePopupIfOpen, currentSlideIndex, pushSnapshot]
  );

  const openAsset = useCallback(
    (keyOrAliasOrId: string, utterance?: string) => {
      const q = keyOrAliasOrId.toLowerCase().trim();
      const currentSlide = activeDeck.slides[currentSlideIndex];
      const slideBound = activeDeck.assets.find(
        (a) => a.id === currentSlide?.linkedAssetId
      );

      const found =
        // Exact id first: voice passes ids, and the loose match below can pick an earlier asset
        // whose alias happens to be a substring of the id.
        activeDeck.assets.find((a) => a.id === keyOrAliasOrId) ??
        activeDeck.assets.find(
          (a) =>
            a.id.toLowerCase() === q ||
            a.key.toLowerCase() === q ||
            a.title.toLowerCase().includes(q) ||
            a.voiceAliases.some(
              (al) => q.includes(al.toLowerCase()) || al.toLowerCase().includes(q)
            )
        ) ?? slideBound ?? activeDeck.assets[0];

      if (!found) return;
      pushSnapshot();
      setActiveAssetId(found.id);
      setDemoPlaying(found.kind === "demo" || found.kind === "video");

      if (found.openBehavior === "popup" && typeof window !== "undefined") {
        const win = window.open(
          found.url,
          "decklin_stage_asset",
          "width=1180,height=780,menubar=no,toolbar=no,location=yes,status=no"
        );
        popupRef.current = win;
        setPopupWindowOpen(Boolean(win));
      }

      appendCue(
        utterance ?? `Open asset "${found.key}"`,
        `open_asset("${found.key}")`
      );
    },
    [activeDeck.assets, activeDeck.slides, appendCue, currentSlideIndex, pushSnapshot]
  );

  const closeAsset = useCallback(
    (utterance = "Back to presentation") => {
      pushSnapshot();
      closePopupIfOpen();
      setActiveAssetId(null);
      setDemoPlaying(false);
      appendCue(utterance, "close_asset()");
    },
    [appendCue, closePopupIfOpen, pushSnapshot]
  );

  const playDemo = useCallback(
    (keyOrAlias = "demo", utterance = "Play the demo") => {
      const q = keyOrAlias.toLowerCase();
      const found =
        activeDeck.assets.find(
          (a) =>
            a.key.toLowerCase() === q ||
            a.kind === "demo" ||
            a.kind === "video" ||
            a.voiceAliases.some((al) => al.toLowerCase().includes(q))
        ) ?? activeDeck.assets[0];
      if (!found) return;
      openAsset(found.id, utterance);
      setDemoPlaying(true);
      appendCue(utterance, `play_demo("${found.key}")`);
    },
    [activeDeck.assets, appendCue, openAsset]
  );

  const undoLastAction = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      closePopupIfOpen();
      setCurrentSlideIndex(last.slideIndex);
      setActiveAssetId(last.activeAssetId);
      setDemoPlaying(last.demoPlaying);
      appendCue("Undo previous stage action", "undo()", false);
      return prev.slice(0, -1);
    });
  }, [appendCue, closePopupIfOpen]);

  const getStateSnapshot = useCallback((): StageStatePayload => {
    const s = activeDeck.slides[currentSlideIndex] ?? null;
    const a = activeDeck.assets.find((item) => item.id === activeAssetId) ?? null;
    return {
      deckId: activeDeck.id,
      deckTitle: activeDeck.title,
      micListening,
      currentSlideIndex,
      totalSlides: activeDeck.slides.length,
      currentSlide: s
        ? {
            code: s.code,
            section: s.section,
            title: s.title,
            topicKeywords: s.topicKeywords,
            linkedAssetId: s.linkedAssetId,
          }
        : null,
      activeAsset: a
        ? {
            id: a.id,
            key: a.key,
            title: a.title,
            kind: a.kind,
            openBehavior: a.openBehavior,
          }
        : null,
      slides: activeDeck.slides.map((sl) => ({
        index: sl.index,
        code: sl.code,
        section: sl.section,
        title: sl.title,
        keywords: sl.topicKeywords,
      })),
      registeredAssets: activeDeck.assets.map((as) => ({
        id: as.id,
        key: as.key,
        title: as.title,
        aliases: as.voiceAliases,
        kind: as.kind,
      })),
    };
  }, [activeAssetId, activeDeck, currentSlideIndex, micListening]);

  const interpretNaturalUtterance = useCallback(
    (utterance: string, options?: { allowEdits?: boolean }) => {
      const q = utterance.trim();
      if (!q) return;
      const lower = q.toLowerCase();
      const allowEdits = options?.allowEdits ?? false;

      // Practice Mode live AI/voice editing commands (locked out in Present Mode)
      if (allowEdits) {
        const currentSlide = activeDeck.slides[currentSlideIndex];
        if (currentSlide) {
          const titleMatch = q.match(/^(?:change|set|update)\s+(?:title|headline)\s+(?:to\s+)?(.+)$/i);
          if (titleMatch) {
            updateSlide(activeDeck.id, currentSlide.id, { title: titleMatch[1].trim() });
            appendCue(q, `edit_slide.title("${titleMatch[1].trim()}")`, false);
            return;
          }

          const subtitleMatch = q.match(/^(?:change|set|update)\s+subtitle\s+(?:to\s+)?(.+)$/i);
          if (subtitleMatch) {
            updateSlide(activeDeck.id, currentSlide.id, { subtitle: subtitleMatch[1].trim() });
            appendCue(q, `edit_slide.subtitle("${subtitleMatch[1].trim()}")`, false);
            return;
          }

          const addBulletMatch = q.match(/^add\s+(?:bullet|point)\s+(.+)$/i);
          if (addBulletMatch) {
            updateSlide(activeDeck.id, currentSlide.id, {
              bullets: [...currentSlide.bullets, addBulletMatch[1].trim()],
            });
            appendCue(q, `edit_slide.add_bullet("${addBulletMatch[1].trim()}")`, false);
            return;
          }

          if (lower === "remove last bullet" || lower === "delete last bullet") {
            updateSlide(activeDeck.id, currentSlide.id, {
              bullets: currentSlide.bullets.slice(0, -1),
            });
            appendCue(q, "edit_slide.remove_last_bullet()", false);
            return;
          }

          const noteMatch = q.match(/^(?:add|set|update)\s+(?:speaker\s+)?notes?\s+(?:to\s+)?(.+)$/i);
          if (noteMatch) {
            updateSlide(activeDeck.id, currentSlide.id, { speakerNotes: noteMatch[1].trim() });
            appendCue(q, "edit_slide.speaker_notes()", false);
            return;
          }
        }
      }

      if (lower === "undo" || lower.includes("undo that")) {
        undoLastAction();
        return;
      }
      if (
        lower.includes("back to the presentation") ||
        lower.includes("back to slides") ||
        lower.includes("close") ||
        lower.includes("return to deck")
      ) {
        closeAsset(q);
        return;
      }
      if (lower.includes("play") && lower.includes("demo")) {
        playDemo("demo", q);
        return;
      }
      // Check registered asset aliases first
      const matchedAsset = activeDeck.assets.find(
        (a) =>
          lower.includes(a.key.toLowerCase()) ||
          a.voiceAliases.some((al) => lower.includes(al.toLowerCase()))
      );
      if (matchedAsset) {
        openAsset(matchedAsset.id, q);
        return;
      }
      if (lower.includes("previous") || lower.includes("last slide") || lower.includes("go back")) {
        prevSlide(q);
        return;
      }
      if (lower.includes("next") || lower.includes("move on") || lower.includes("advance")) {
        nextSlide(q);
        return;
      }
      // Check slide number or topic
      const slideMatch = lower.match(/slide\s+(\d+)/);
      if (slideMatch) {
        goToSlide(parseInt(slideMatch[1], 10) - 1, q);
        return;
      }
      const topicIdx = activeDeck.slides.findIndex(
        (s) =>
          lower.includes(s.section.toLowerCase()) ||
          s.topicKeywords.some((kw) => lower.includes(kw.toLowerCase()))
      );
      if (topicIdx >= 0) {
        goToSlide(topicIdx, q);
        return;
      }
      nextSlide(q);
    },
    [activeDeck.assets, activeDeck.id, activeDeck.slides, appendCue, closeAsset, currentSlideIndex, goToSlide, nextSlide, openAsset, playDemo, prevSlide, undoLastAction, updateSlide]
  );

  // Expose window.__DECKLIN_MCP__ so VoiceOS / WebSocket client can call stage tools directly
  useEffect(() => {
    if (typeof window === "undefined") return;
    (window as unknown as Record<string, unknown>).__DECKLIN_MCP__ = {
      next_slide: () => nextSlide("VoiceOS: next_slide"),
      prev_slide: () => prevSlide("VoiceOS: prev_slide"),
      go_to_slide: (target: number | string) => goToSlide(target, `VoiceOS: go_to_slide(${target})`),
      open_asset: (key: string) => openAsset(key, `VoiceOS: open_asset("${key}")`),
      close_asset: () => closeAsset("VoiceOS: close_asset"),
      play_demo: (key?: string) => playDemo(key, `VoiceOS: play_demo("${key ?? "demo"}")`),
      undo: () => undoLastAction(),
      get_state: () => getStateSnapshot(),
      utterance: (text: string) => interpretNaturalUtterance(text),
    };
  }, [
    closeAsset,
    getStateSnapshot,
    goToSlide,
    interpretNaturalUtterance,
    nextSlide,
    openAsset,
    playDemo,
    prevSlide,
    undoLastAction,
  ]);

  return (
    <PodiumContext.Provider
      value={{
        decks,
        activeDeckId: activeDeck.id,
        activeDeck,
        setActiveDeckId,
        createDeck,
        importDeck,
        updateDeckMeta,
        deleteDeck,
        duplicateDeck,
        resetPitchDeck,
        currentSlideIndex,
        setCurrentSlideIndex,
        addSlide,
        updateSlide,
        moveSlide,
        duplicateSlide,
        deleteSlide,
        addAsset,
        updateAsset,
        removeAsset,
        uploadSignal,
        micListening,
        setMicListening,
        activeAssetId,
        demoPlaying,
        setDemoPlaying,
        popupWindowOpen,
        nextSlide,
        prevSlide,
        goToSlide,
        openAsset,
        closeAsset,
        playDemo,
        undoLastAction,
        canUndo: undoStack.length > 0,
        getStateSnapshot,
        interpretNaturalUtterance,
        transcriptLog,
        lastCue: transcriptLog[0] ?? null,
      }}
    >
      {children}
    </PodiumContext.Provider>
  );
}

export function usePodium() {
  const ctx = useContext(PodiumContext);
  if (!ctx) {
    throw new Error("usePodium must be used inside PodiumProvider");
  }
  return ctx;
}
