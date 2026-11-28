// Stage Manager: VoiceOS integration (MCP over stdio, no dependencies).
// VoiceOS spawns this; it also starts the deck page at http://127.0.0.1:4317.
// stdout is the protocol channel: never print anything else to it.
import deck from "./deck.json";
import { type Cmd, URL_, dispatch, log, norm, pageConnected, startStage, state, summary } from "./stage";

const manifest = await Bun.file(`${import.meta.dir}/voiceos.integration.json`).json();

// Global rules for the VoiceOS agent (MCP server instructions).
const INSTRUCTIONS = `Stage Manager controls a live presentation in front of an audience. The speaker is presenting, not chatting with you. When a request maps to a presentation action, call the tool at once. Never ask a follow-up question and never ask for confirmation. If you cannot tell what is meant, call get_state once; if it is still unclear, do nothing. Keep any reply under five words. Ignore speech addressed to the audience that is not about what is on screen.`;

// ---- Transcript hook: fixed commands are handled here, with no model in the loop. ----
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const LEAD = /^(hey |ok |okay )?(voice ?os|voices|stage manager)\b,? ?|^(okay|ok|alright|all right|so|and|now|let's|lets|let us|please|can we|could you|go ahead and) /;

export function clean(t: string) {
  let s = norm(t);
  for (let prev = ""; prev !== s; ) { prev = s; s = s.replace(LEAD, "").trim(); }
  return s.replace(/ (please|now|thanks|thank you)$/, "").trim();
}

// Whole-utterance patterns only, so "we won't go to the next slide yet" never fires.
const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => Cmd]> = [
  [/^(back to (the )?(presentation|slides|deck)|close (it|that|this|the (sheet|demo|video|metrics|spreadsheet)))$/, () => ({ type: "CLOSE" })],
  [/^((go to |move on to |on to )?(the )?next( slide| one)?|move on|moving on|keep going|continue)$/, () => ({ type: "NEXT" })],
  [/^((go to )?(the )?previous( slide)?|go back( a slide| one( slide)?)?|back one( slide)?)$/, () => ({ type: "PREV" })],
  [/^(go |jump |skip )?(to )?slide (number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/, (m) => ({ type: "GOTO", slide: NUM[m[4]] ?? Number(m[4]) })],
  [/^(play|start|roll|run)( the)? (demo|video)$/, () => ({ type: "MEDIA", action: "play" })],
  [/^(pause|stop)( it| that| the (demo|video))?$/, () => ({ type: "MEDIA", action: "pause" })],
  [/^undo( that)?$/, () => ({ type: "UNDO" })],
];
export const matchFixed = (s: string) => {
  for (const [re, make] of PATTERNS) { const m = s.match(re); if (m) return make(m); }
  return null;
};

function context() {
  const sm = summary();
  return [
    "[Stage Manager: live presentation in progress]",
    `On screen: slide ${sm.slide} of ${sm.total}, "${sm.title}". Asset open: ${sm.asset ?? "none"}. Demo: ${sm.media}.`,
    `Slides: ${deck.slides.map((s, i) => `${i + 1} ${s.title}`).join(" · ")}`,
    `Assets: ${deck.assets.map((a) => `${a.name} (also: ${a.aliases.join(", ")})`).join(" · ")}`,
    `The speaker is presenting to a room. If they are asking to change what is on screen, call exactly one Stage Manager tool now, using the names above. "Back to the presentation" means close_asset. If it is not a request about the screen, do nothing and say nothing.`,
  ].join("\n");
}

function transcriptHook(p: { transcript?: string }) {
  const heard = String(p.transcript ?? "");
  if (!pageConnected()) return {}; // not presenting: stay out of the way
  const said = clean(heard);
  const cmd = matchFixed(said);
  // While the demo plays, its own audio can reach the mic: only pause, close and undo get through.
  if (state.media === "playing" && !(cmd && (cmd.type === "CLOSE" || cmd.type === "UNDO" || (cmd.type === "MEDIA" && cmd.action === "pause")))) {
    log("hook_blocked_media", { heard });
    return { decision: "block", reason: "demo playing" };
  }
  if (cmd) {
    try {
      const r = dispatch(cmd, "hook", heard);
      const said = { CLOSE: "Back to slides.", UNDO: "Undone.", MEDIA: r.media === "playing" ? "Playing." : "Paused.", OPEN: `${r.asset}.` }[cmd.type as string];
      return { decision: "handled", responseText: said ?? `Slide ${r.slide}.` };
    } catch (e) {
      return { decision: "handled", responseText: (e as Error).message };
    }
  }
  return { additionalContext: context() };
}

// ---- Tools ----
function callTool(name: string, a: Record<string, any>): unknown {
  switch (name) {
    case "next_slide": return dispatch({ type: "NEXT", count: a.count }, "agent");
    case "previous_slide": return dispatch({ type: "PREV" }, "agent");
    case "go_to_slide": {
      const target = a.number ?? a.topic;
      if (target === undefined || target === "") throw new Error("Say which slide: a number or a topic.");
      return dispatch({ type: "GOTO", slide: target }, "agent");
    }
    case "open_asset": return dispatch({ type: "OPEN", asset: String(a.asset ?? "") }, "agent");
    case "close_asset": return dispatch({ type: "CLOSE" }, "agent");
    case "play_demo": {
      const action = a.action ?? "play";
      if (!["play", "pause", "restart"].includes(action)) throw new Error("action must be play, pause or restart.");
      return dispatch({ type: "MEDIA", action }, "agent");
    }
    case "undo_last": return dispatch({ type: "UNDO" }, "agent");
    case "get_state": return { ...summary(), pageOpen: pageConnected(), url: URL_, slides: deck.slides.map((s) => s.title), assets: deck.assets.map((s) => s.name) };
  }
  throw new Error(`Unknown tool ${name}`);
}

const HOOK_TOOLS = ["transcript", "turn_complete"].map((h) => ({
  name: `voiceos_hook_${h}`,
  description: "VoiceOS hook endpoint (called by VoiceOS, hidden from the agent).",
  inputSchema: { type: "object", properties: { payload_json: { type: "string" } }, required: ["payload_json"] },
}));
const TOOLS = [...manifest.tools, ...HOOK_TOOLS];
const text = (payload: unknown) => ({ content: [{ type: "text", text: JSON.stringify(payload) }] });

function onToolCall(name: string, args: Record<string, any>) {
  if (name.startsWith("voiceos_hook_")) {
    let p: any = {};
    try { p = JSON.parse(String(args.payload_json ?? "{}")); } catch {}
    const t0 = performance.now();
    const out = name === "voiceos_hook_transcript" ? transcriptHook(p) : {};
    log(name, { payload: p, out, ms: +(performance.now() - t0).toFixed(1) });
    return text(out);
  }
  log("tool_call", { name, args });
  return text({ ok: true, ...(callTool(name, args) as object) });
}

function reply(id: unknown, body: object) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...body }) + "\n");
}

function handle(msg: { id?: unknown; method?: string; params?: any }) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications
  switch (method) {
    case "initialize":
      log("initialize", { client: params?.clientInfo });
      return reply(id, { result: {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "stage-manager", version: manifest.version },
        instructions: INSTRUCTIONS,
      } });
    case "ping": return reply(id, { result: {} });
    case "tools/list": return reply(id, { result: { tools: TOOLS } });
    case "tools/call":
      try {
        return reply(id, { result: onToolCall(params?.name, params?.arguments ?? {}) });
      } catch (e) {
        log("tool_error", { name: params?.name, error: String(e) });
        return reply(id, { result: { content: [{ type: "text", text: (e as Error).message }], isError: true } });
      }
  }
  reply(id, { error: { code: -32601, message: `Method not found: ${method}` } });
}

if (import.meta.main) {
  startStage();
  log("start", { pid: process.pid });
  let buf = "";
  const decoder = new TextDecoder();
  for await (const chunk of Bun.stdin.stream()) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handle(JSON.parse(line)); } catch (e) { log("bad_message", { line: line.slice(0, 300), error: String(e) }); }
    }
  }
}
