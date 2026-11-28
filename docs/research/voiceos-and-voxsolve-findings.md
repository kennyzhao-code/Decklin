# Research findings: VoiceOS + voxsolve (2026-11-28)

Input for the architecture plan. Sources: VoiceOS docs (docs.voiceos.com, full text
at `https://docs.voiceos.com/llms-full.txt`), the VoiceOS 0.1.43 app installed at
`/Applications/VoiceOS.app`, and voxsolve, an earlier (private) real-time voice project.

## 1. How VoiceOS integrations work

- **An integration is a folder**: `voiceos.integration.json` (the manifest) plus a standard
  **MCP server** (`server.ts`, run with `bun`). VoiceOS's agent lists the server's tools
  and calls them. Tool `description`s are the routing rules the agent reads.
- **There is no raw speech/ASR API.** docs.voiceos.com contains only the 22 integration
  pages (checked the sitemap). VoiceOS does the transcription; integrations never get audio,
  only text (hook inputs and tool arguments).
- **No VoiceOS API key is needed to build one.** You install the folder locally (developer
  preview). "API keys" in the docs are the integration's own keys (e.g. an Anthropic key),
  declared as `auth: { kind: "apiKey" }`. VoiceOS asks for them in the notch, stores them
  encrypted, and injects them as env vars. The app itself needs onboarding/sign-in
  (finish onboarding and sign in on the demo laptop first).
- **SDK:** `bunx @voiceos/integration-sdk init "<Name>"` scaffolds manifest, server,
  `verify.ts`, `AGENTS.md`. `bunx @voiceos/integration-sdk validate voiceos.integration.json`.
- **Runtimes:**
  - `local-mcp`: VoiceOS spawns the server as a child process over stdio. Default.
  - `remote-mcp`: we host a Streamable-HTTP MCP server and VoiceOS connects. Docs show
    `https://` URLs; **unverified whether `http://localhost` is accepted.**
  - `network` permission limits egress to listed domains. **Unverified whether that
    applies to localhost** (matters if a local-mcp server talks to our web app over WS).
- **Confirmation policy:** acting tools must declare a confirmation card, read-only tools
  must not. "Instantly reversible media-transport verbs (play, pause, skip) count as
  reads", so slide navigation can plausibly be declared confirmation-free. "Open" is
  listed as acting. Users can switch any tool's **Asks first** toggle off.
- **Fast intents:** up to 30 per app; a dedicated selector runs in parallel with the agent
  with a **600 ms** budget and wins on short, single-action requests. Slots can be
  `enum` with `valuesFrom: "tool"`, i.e. live choices (≤30, e.g. slide titles, asset
  names) published via tool `_meta`. Good fit for "next slide", "go to {slide}",
  "open {asset}".
- **Hooks** (reserved `voiceos_hook_*` tools, hidden from the agent, need the
  `transcript` permission):
  | Hook | Budget | Can |
  |---|---|---|
  | `transcript` | 500 ms | see final agent-mode input before the agent; rewrite, add context, block, or **handle the turn itself** (agent never runs) |
  | `dictation` | 250 ms | see polished dictation before paste; rewrite or **consume** it. Only fires while a listed app (bundle id) is frontmost |
  | `preToolUse` / `postToolUse` | 2 s | tap our own tool calls |
  | `turnComplete` | not awaited | receipt of the turn |
  All fail open (slow handler = no handler).
- **ASR hints:** `asr.vocabulary` up to 50 terms per app; host includes ~10 across apps.
- **Cards:** glance result cards (≤3 blocks) and sandboxed HTML widgets in the notch.
- **Reference code on disk:** `/Applications/VoiceOS.app/Contents/Resources/bundled-integrations/`
  (apple-music, claude-code, cue, google-docs, manus, …). `claude-code` and `manus`
  use hooks/widgets/reminders in `server.ts`.

## 2. Listening model (the biggest open question)

Found in the app bundle, not the docs:
- **Hands-Free Agent mode** exists: double-tap the Agent shortcut to speak without holding a
  key. While it is active, **wake words** start a new agent command. The default wake
  word is `"VoiceOS"`, and it's configurable. Logs show committed turns **without a wake word are
  ignored** (`[HandsFree] No wake word in committed turn — ignoring`).
- **Hands-Free Dictation** also exists (start/stop without holding a key).

So natural speech like "okay, let's move on to the next slide" will not reach our tools
in hands-free agent mode unless it contains a wake word. Candidate routes:
1. **Wake-word agent mode:** "VoiceOS, next slide". Simple and fully supported, but less magical.
2. **Custom wake words** set to presenter-ish phrases (e.g. "next slide", "let's"). Untested;
   may misfire or be rejected.
3. **Hands-free dictation + `dictation` hook** with the browser as the listed frontmost app:
   consume every chunk (nothing pasted), forward to our own intent engine. This gives a
   continuous transcript like voxsolve's. Untested: does the hook fire per utterance
   during hands-free dictation, or only at stop?
4. **Own STT for ambient intent** (voxsolve-style Deepgram) + VoiceOS for explicit commands.
   Most control, but it sidelines VoiceOS.

## 3. What to reuse from voxsolve

voxsolve is a real-time voice copilot (Python, Deepgram Nova-3 → Haiku fast layer →
Sonnet deep layer → one-screen doc over SSE). Lessons that transfer:
- **Fast/slow split.** A cheap fast model on every committed utterance; spend patience only
  on expensive work. For us: deterministic/fast path for nav, LLM only for fuzzy intent.
- **Line protocol beats JSON tool calls for latency**: measured first edit 1.79 s → 0.87 s
  on Haiku. Relevant if we run our own intent model instead of the VoiceOS agent.
- **Single-flight, latest-wins** scheduling; epoch tokens + real task cancel for stale work.
- **Commit policy** for when an utterance is "done" (speech_final + punctuation hold 0.8 s,
  UtteranceEnd backstop) and a **backchannel filter** ("okay", "um" never trigger).
- **Validate model output in code**, never trust the prompt for limits; invalid actions
  are rejected with a reason.
- **Low-confidence words** marked `[?word?]` so the model treats them skeptically.
- **Replayable session log** (every STT event, decision, action, paint) + `replay` through
  new prompts: lets us rehearse a pitch once and tune intent prompts offline.
- **Page reliability:** SSE/WS with paint acknowledgements, a heartbeat, and a visible
  "Disconnected" banner; a manual override key/button for when voice misfires.
