// Stage: the single source of truth for what is on screen, plus the local page server.
// Every change (voice tool, hook, keyboard) goes through dispatch().
import type { ServerWebSocket } from "bun";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import defaultDeck from "./deck.json";
// Imported (not read from disk) so deploy.ts can bundle everything into one server.ts:
// VoiceOS only keeps a fixed set of file names when it copies an app folder.
import deckHtml from "./deck.html" with { type: "text" };

export const PORT = Number(process.env.STAGE_PORT ?? 4317);
export const URL_ = `http://127.0.0.1:${PORT}`;
const LOG = process.env.STAGE_LOG ?? `${homedir()}/Library/Logs/terminalx-stage-manager.jsonl`;
mkdirSync(dirname(LOG), { recursive: true });
export function log(event: string, data: unknown = {}) {
  appendFileSync(LOG, JSON.stringify({ t: Date.now(), iso: new Date().toISOString(), event, data }) + "\n");
}

export type Cmd =
  | { type: "NEXT"; count?: number }
  | { type: "PREV" }
  | { type: "GOTO"; slide: number | string }
  | { type: "OPEN"; asset: string }
  | { type: "CLOSE" }
  | { type: "MEDIA"; action: "play" | "pause" | "restart" }
  | { type: "UNDO" }
  | { type: "APP"; app: string } // bring an allowlisted desktop app to the front (server.ts)
  | { type: "RETURN" }; // bring the deck's window back to the front (server.ts)

type Media = "idle" | "playing" | "paused";
type State = { slide: number; asset: string | null; media: Media };
type Deck = {
  slides: Array<{ title: string; keywords: string[]; subtitle?: string; bullets?: string[] }>;
  assets: Array<{ id: string; name: string; kind: string; aliases: string[] }>;
};
// The deck in use: deck.json until the web app sends its own in a `hello` (see setDeck).
export const deck: Deck = { slides: [...defaultDeck.slides], assets: [...defaultDeck.assets] };
export const state: State = { slide: 0, asset: null, media: "idle" };
const history: State[] = [];

// Deck text from the page reaches the agent (hook context, tool results), so cap and flatten it.
const clip = (v: unknown, n: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const list = (v: unknown, max: number, n: number) => (Array.isArray(v) ? v : []).slice(0, max).map((x) => clip(x, n)).filter(Boolean);

export function setDeck(input: any) {
  const slides = (Array.isArray(input?.slides) ? input.slides : []).slice(0, 60)
    .map((s: any) => ({ title: clip(s?.title, 80) || "Untitled", keywords: list(s?.keywords, 10, 40) }));
  const assets = (Array.isArray(input?.assets) ? input.assets : []).slice(0, 30)
    .map((a: any) => ({ id: clip(a?.id, 64), name: clip(a?.name, 60), kind: clip(a?.kind, 20), aliases: list(a?.aliases, 10, 40) }))
    .filter((a: { id: string; name: string }) => /^[\w-]+$/.test(a.id) && a.name);
  if (!slides.length) throw new Error("The deck has no slides.");
  deck.slides = slides;
  deck.assets = assets;
  state.slide = Math.min(state.slide, slides.length - 1);
  if (state.asset && !assets.some((a: { id: string }) => a.id === state.asset)) { state.asset = null; state.media = "idle"; }
  history.length = 0;
  log("deck_loaded", { slides: slides.length, assets: assets.length });
}

// The page moved on its own (keyboard, mouse, its own undo): adopt its state so voice commands
// start from what the room actually sees. Invalid fields keep the current value.
function syncFromPage(s: any) {
  const slide = Number.isInteger(s?.slide) && s.slide >= 0 && s.slide < deck.slides.length ? s.slide : state.slide;
  const asset = s?.asset === null ? null : deck.assets.some((a) => a.id === s?.asset) ? s.asset : state.asset;
  const media: Media = ["idle", "playing", "paused"].includes(s?.media) ? s.media : state.media;
  const next = { slide, asset, media };
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  history.push({ ...state });
  Object.assign(state, next);
  log("page_sync", next);
}
const clients = new Set<ServerWebSocket<unknown>>();

export const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const BOOT = Date.now(); // lets the page notice a restarted server and restore its slide
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2 && !["the", "and", "slide", "our", "about"].includes(w)));

// Resolve a spoken slide reference (number or topic) to an index. Ambiguous or weak -> error, never a guess.
export function findSlide(q: number | string): number {
  const n = typeof q === "number" ? q : /^\d+$/.test(String(q).trim()) ? Number(q) : NaN;
  if (!Number.isNaN(n)) {
    if (!Number.isInteger(n) || n < 1 || n > deck.slides.length) throw new Error(`There is no slide ${n}. The deck has ${deck.slides.length} slides.`);
    return n - 1;
  }
  const want = norm(String(q));
  const exact = deck.slides.findIndex((s) => norm(s.title) === want || s.keywords.some((k) => norm(k) === want));
  if (exact >= 0) return exact;
  const qw = words(want);
  const scored = deck.slides
    .map((s, i) => ({ i, score: [...words([s.title, ...s.keywords].join(" "))].filter((w) => qw.has(w)).length }))
    .sort((a, b) => b.score - a.score);
  if (!scored[0].score || scored[0].score === scored[1]?.score) {
    throw new Error(`No single slide matches "${q}". Slides: ${deck.slides.map((s, i) => `${i + 1} ${s.title}`).join(", ")}.`);
  }
  return scored[0].i;
}

export function findAsset(q: string) {
  const want = norm(q).replace(/^the /, "");
  const a = deck.assets.find((a) => norm(a.name) === want || a.id === want || a.aliases.some((x) => norm(x).replace(/^the /, "") === want));
  if (!a) throw new Error(`Unknown asset "${q}". Assets: ${deck.assets.map((a) => a.name).join(", ")}.`);
  return a;
}

export function summary() {
  const s = deck.slides[state.slide];
  const asset = deck.assets.find((a) => a.id === state.asset)?.name ?? null;
  return { slide: state.slide + 1, total: deck.slides.length, title: s.title, asset, media: state.media };
}

export const pageConnected = () => clients.size > 0;

export function dispatch(cmd: Cmd, source: string, heard?: string) {
  if (!pageConnected()) throw new Error("Stage Manager is not presenting right now. Do nothing.");
  const before = { ...state };
  const last = deck.slides.length - 1;
  switch (cmd.type) {
    case "NEXT": {
      if (state.slide === last) throw new Error("Already on the last slide.");
      const count = Number.isInteger(cmd.count) ? Math.max(1, Math.min(5, cmd.count!)) : 1;
      state.slide = Math.min(last, state.slide + count);
      state.asset = null; state.media = "idle";
      break;
    }
    case "PREV": {
      if (state.slide === 0) throw new Error("Already on the first slide.");
      state.slide -= 1; state.asset = null; state.media = "idle";
      break;
    }
    case "GOTO": state.slide = findSlide(cmd.slide); state.asset = null; state.media = "idle"; break;
    case "OPEN": {
      const a = findAsset(cmd.asset);
      if (state.asset !== a.id) state.media = "idle";
      state.asset = a.id;
      break;
    }
    case "CLOSE": {
      if (!state.asset) throw new Error("Nothing is open. The slides are already showing.");
      state.asset = null; state.media = "idle";
      break;
    }
    case "MEDIA": {
      const demo = deck.assets.find((a) => a.id === state.asset && (a.kind === "video" || a.kind === "demo"))
        ?? deck.assets.find((a) => a.kind === "video" || a.kind === "demo");
      if (cmd.action !== "pause") {
        if (!demo) throw new Error("This deck has no demo or video.");
        state.asset = demo.id;
      }
      else if (state.media !== "playing") throw new Error("Nothing is playing.");
      state.media = cmd.action === "pause" ? "paused" : "playing";
      break;
    }
    case "UNDO": {
      const prev = history.pop();
      if (!prev) throw new Error("Nothing to undo.");
      // Never restart the demo by undoing past it: restore it paused.
      Object.assign(state, prev, prev.media === "playing" ? { media: "paused" } : {});
      break;
    }
  }
  // Skip no-op changes so the next "undo" always visibly does something.
  if (cmd.type !== "UNDO" && JSON.stringify(before) !== JSON.stringify(state)) history.push(before);
  const out = summary();
  broadcast({ type: "state", state, cmd, source, heard: heard ?? null });
  log("dispatch", { source, heard, cmd, result: out });
  return out;
}

// The page reports a video that finished on its own.
function mediaEnded() {
  if (state.media !== "playing") return;
  state.media = "idle";
  broadcast({ type: "state", state, cmd: null, source: "page", heard: null });
}

export const notifyPage = (msg: unknown) => broadcast(msg);

// Always-on transcripts from the page's own speech recognition ({type:"heard"}); server.ts decides.
let onHeard: (text: string) => void = () => {};
export const setOnHeard = (fn: (text: string) => void) => { onHeard = fn; };
// The page reports when it's hidden/visible (e.g. behind Excel), so server.ts can track app switching.
let onVisibility: (hidden: boolean) => void = () => {};
export const setOnVisibility = (fn: (hidden: boolean) => void) => { onVisibility = fn; };
// The page applied (or undid) a voice edit; `undoable` = how many edits it can still undo.
let onEdited: (undoable: number) => void = () => {};
export const setOnEdited = (fn: (undoable: number) => void) => { onEdited = fn; };

function broadcast(msg: unknown) {
  const s = JSON.stringify(msg);
  for (const c of clients) c.send(s);
}

// Our stand-in page, the Podium web app in dev (localhost:3000), plus any in STAGE_ORIGINS.
const ALLOWED_ORIGINS = new Set([
  URL_, `http://localhost:${PORT}`, "http://localhost:3000", "http://127.0.0.1:3000",
  ...(process.env.STAGE_ORIGINS?.split(",").map((o) => o.trim()).filter(Boolean) ?? []),
]);

export function startStage(attempt = 0) {
  try {
    Bun.serve({
      hostname: "127.0.0.1",
      port: PORT,
      fetch(req, server) {
        const { pathname } = new URL(req.url);
        if (pathname === "/ws") {
          // Only our own page may drive the deck, not any other site open in the browser.
          if (!ALLOWED_ORIGINS.has(req.headers.get("origin") ?? "")) return new Response("forbidden", { status: 403 });
          return server.upgrade(req) ? undefined : new Response("upgrade failed", { status: 400 });
        }
        if (pathname === "/") return new Response(deckHtml, { headers: { "content-type": "text/html; charset=utf-8" } });
        if (pathname === "/deck.json") return Response.json(deck);
        return new Response("not found", { status: 404 });
      },
      websocket: {
        open(ws) {
          clients.add(ws);
          ws.send(JSON.stringify({ type: "state", state, cmd: null, source: "connect", heard: null, boot: BOOT }));
          log("page_connected", { clients: clients.size });
        },
        close(ws) { clients.delete(ws); log("page_disconnected", { clients: clients.size }); },
        message(ws, raw) {
          try {
            const msg = JSON.parse(String(raw));
            if (msg.type === "media_ended") return mediaEnded();
            if (msg.type === "hello") return setDeck(msg.deck);
            if (msg.type === "sync") return syncFromPage(msg.state);
            // Keep the END of long phrases: the wake word and command usually come last.
            if (msg.type === "heard") return onHeard(clip(msg.text, 4000).slice(-300));
            if (msg.type === "visibility") return onVisibility(msg.hidden === true);
            if (msg.type === "edited") return onEdited(Math.max(0, Number(msg.undoable) || 0));
            // The page's speech recognizer life-cycle (started / start_failed / error), for diagnosis.
            if (msg.type === "listen") return log("listen", { event: clip(msg.event, 20), detail: clip(msg.detail, 80) });
            if (msg.type === "cmd") dispatch(msg.cmd as Cmd, "keyboard");
          } catch (e) {
            ws.send(JSON.stringify({ type: "error", error: (e as Error).message }));
          }
        },
      },
    });
    log("stage_started", { url: URL_ });
  } catch (e) {
    // Usually the previous copy is still exiting after a VoiceOS restart: retry for ~10 s.
    log("stage_failed", { error: String(e), attempt });
    if (attempt < 20) setTimeout(() => startStage(attempt + 1), 500);
  }
}
