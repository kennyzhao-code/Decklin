// Voice Probe: a VoiceOS integration that records what VoiceOS sends us.
// Plain MCP over stdio (newline-delimited JSON-RPC), no dependencies.
// stdout is the protocol channel: never print anything else to it.
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname } from "node:path";

const LOG = process.env.PROBE_LOG ?? `${homedir()}/Library/Logs/terminalx-voice-probe.jsonl`;
mkdirSync(dirname(LOG), { recursive: true });

let lastT = Date.now();
function log(event: string, data: unknown = {}) {
  const t = Date.now();
  appendFileSync(LOG, JSON.stringify({ t, iso: new Date(t).toISOString(), dt_ms: t - lastT, event, data }) + "\n");
  lastT = t;
}

const manifest = await Bun.file(new URL("./voiceos.integration.json", import.meta.url)).json();
const HOOKS = ["transcript", "dictation", "turn_complete"];
const TOOLS = [
  ...manifest.tools,
  ...HOOKS.map((h) => ({
    name: `voiceos_hook_${h}`,
    description: "VoiceOS hook endpoint (called by VoiceOS, hidden from the agent).",
    inputSchema: { type: "object", properties: { payload_json: { type: "string" } }, required: ["payload_json"] },
  })),
];

let slide = 1;
const text = (payload: unknown) => ({ content: [{ type: "text", text: JSON.stringify(payload) }] });

// Whole-utterance match only, after stripping a leading wake word / filler.
const NEXT = /^(next slide|next|move on|moving on)$/;
function normalize(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(hey )?(voice ?os|voice probe)\b ?/, "").replace(/^(okay|ok|so|let's|lets|please) /, "").trim();
}

function callTool(name: string, args: Record<string, unknown>) {
  if (name.startsWith("voiceos_hook_")) {
    let payload: unknown = args;
    try { payload = JSON.parse(String(args.payload_json ?? "{}")); } catch { /* log raw args */ }
    log(name, payload);
    if (name === "voiceos_hook_transcript") {
      const said = normalize(String((payload as { transcript?: string }).transcript ?? ""));
      if (NEXT.test(said)) {
        slide += 1;
        log("handled_by_hook", { said, slide });
        return text({ decision: "handled", responseText: `Slide ${slide}.` });
      }
    }
    return text({}); // continue untouched
  }
  log("tool_call", { name, args });
  if (name === "next_slide") return text({ ok: true, slide: (slide += 1) });
  if (name === "open_asset") {
    if (!["Metrics", "Demo"].includes(String(args.asset))) throw new Error(`Unknown asset. Choices: Metrics, Demo.`);
    return text({ ok: true, open: args.asset });
  }
  throw new Error(`Unknown tool ${name}`);
}

function reply(id: unknown, result?: unknown, error?: { code: number; message: string }) {
  process.stdout.write(JSON.stringify(error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result }) + "\n");
}

function handle(msg: { id?: unknown; method?: string; params?: any }) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications
  if (method === "initialize") {
    log("initialize", { client: params?.clientInfo, protocolVersion: params?.protocolVersion });
    return reply(id, {
      protocolVersion: params?.protocolVersion ?? "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "voice-probe", version: manifest.version },
    });
  }
  if (method === "ping") return reply(id, {});
  if (method === "tools/list") return reply(id, { tools: TOOLS });
  if (method === "tools/call") {
    try {
      return reply(id, callTool(params?.name, params?.arguments ?? {}));
    } catch (e) {
      log("tool_error", { name: params?.name, error: String(e) });
      return reply(id, { content: [{ type: "text", text: String((e as Error).message) }], isError: true });
    }
  }
  reply(id, undefined, { code: -32601, message: `Method not found: ${method}` });
}

log("start", { pid: process.pid, cwd: process.cwd() });
let buf = "";
const decoder = new TextDecoder();
for await (const chunk of Bun.stdin.stream()) {
  buf += decoder.decode(chunk, { stream: true });
  let nl;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch (e) { log("bad_message", { line: line.slice(0, 500), error: String(e) }); }
  }
}
