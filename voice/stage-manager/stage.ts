// Stage: the single source of truth for what is on screen, plus the local page server.
// Every change (voice tool, hook, keyboard) goes through dispatch().
import type { ServerWebSocket } from "bun";
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";
import deck from "./deck.json";

export const PORT = 4317;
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
  | { type: "UNDO" };

type Media = "idle" | "playing" | "paused";
type State = { slide: number; asset: string | null; media: Media };
export const state: State = { slide: 0, asset: null, media: "idle" };
const history: State[] = [];
const clients = new Set<ServerWebSocket<unknown>>();

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2 && !["the", "and", "slide", "our", "about"].includes(w)));

// Resolve a spoken slide reference (number or topic) to an index. Ambiguous or weak -> error, never a guess.
export function findSlide(q: number | string): number {
  const n = typeof q === "number" ? q : /^\d+$/.test(String(q).trim()) ? Number(q) : NaN;
  if (!Number.isNaN(n)) {
    if (n < 1 || n > deck.slides.length) throw new Error(`There is no slide ${n}. The deck has ${deck.slides.length} slides.`);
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
  if (!pageConnected()) throw new Error(`The deck page isn't open. Open ${URL_} in the browser.`);
  const before = { ...state };
  const last = deck.slides.length - 1;
  switch (cmd.type) {
    case "NEXT": {
      if (state.slide === last) throw new Error("Already on the last slide.");
      state.slide = Math.min(last, state.slide + Math.max(1, Math.min(5, cmd.count ?? 1)));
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
      const demo = deck.assets.find((a) => a.kind === "video")!;
      if (cmd.action !== "pause") state.asset = demo.id;
      else if (state.media !== "playing") throw new Error("Nothing is playing.");
      state.media = cmd.action === "pause" ? "paused" : "playing";
      break;
    }
    case "UNDO": {
      const prev = history.pop();
      if (!prev) throw new Error("Nothing to undo.");
      Object.assign(state, prev);
      break;
    }
  }
  if (cmd.type !== "UNDO") history.push(before);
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

function broadcast(msg: unknown) {
  const s = JSON.stringify(msg);
  for (const c of clients) c.send(s);
}

const ALLOWED_ORIGINS = new Set([URL_, `http://localhost:${PORT}`]);

export function startStage() {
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
        if (pathname === "/") return new Response(Bun.file(`${import.meta.dir}/deck.html`));
        if (pathname === "/deck.json") return Response.json(deck);
        return new Response("not found", { status: 404 });
      },
      websocket: {
        open(ws) {
          clients.add(ws);
          ws.send(JSON.stringify({ type: "state", state, cmd: null, source: "connect", heard: null }));
          log("page_connected", { clients: clients.size });
        },
        close(ws) { clients.delete(ws); log("page_disconnected", { clients: clients.size }); },
        message(ws, raw) {
          try {
            const msg = JSON.parse(String(raw));
            if (msg.type === "media_ended") return mediaEnded();
            if (msg.type === "cmd") dispatch(msg.cmd as Cmd, "keyboard");
          } catch (e) {
            ws.send(JSON.stringify({ type: "error", error: (e as Error).message }));
          }
        },
      },
    });
    log("stage_started", { url: URL_ });
  } catch (e) {
    log("stage_failed", { error: String(e) }); // usually: port already in use by another copy
  }
}

if (import.meta.main) {
  startStage();
  console.log(`Deck running without VoiceOS (keyboard only): ${URL_}`);
}
