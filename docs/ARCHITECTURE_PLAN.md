# Architecture plan: voice-controlled pitch assistant

> **Historical.** This is the plan written at the start of the hackathon. What was actually built
> is described in the root [README](../README.md) and [`voice/stage-manager/README.md`](../voice/stage-manager/README.md).

Written 2026-11-28 from the VoiceOS docs, the VoiceOS 0.1.43 app bundle, and voxsolve.
Nothing here has been run yet. Latency figures are estimates until spike S2 measures them.
"Unverified" means the docs don't settle it and a spike must.

**Scope split.** Sparsh owns the voice side (sections 3–7 and the spikes): speech → text →
action through VoiceOS. A teammate owns the web app, which only has to implement the contract
in section 8.

**Hard constraint.** docs.voiceos.com has only the integration docs (22 pages). There is no
raw ASR/STT API. We never get audio, word timings or confidence scores from VoiceOS, only
text: the transcript in hooks and the arguments in tool calls.

## 1. Decisions

| Decision | Recommendation | Why | Fallback |
|---|---|---|---|
| Listening | Hands-free Agent mode with a wake word. Add natural lead-ins ("let's", "okay") as extra wake words if spike S3 passes. | The only route the app fully supports today. 3 of the 5 vision lines already start with "let's" or "okay". | Plain wake word ("VoiceOS, next slide"), then push-to-talk Agent shortcut, then keyboard. |
| Runtime | `local-mcp`: a thin stdio adapter that VoiceOS spawns. | Zero infra, and it is what every bundled integration uses. | `remote-mcp` pointed at the stage server (needs an https tunnel if `http://localhost` is rejected; unverified). |
| Bridge | Separate **stage server** (Bun, `127.0.0.1:4317`). The adapter and the web app both connect to it over WebSocket. | State survives VoiceOS "Reload", everything is testable without VoiceOS, and keyboard fallback uses the same path. | Host the WebSocket inside `server.ts` itself (bundled `manus` runs `Bun.serve` on 127.0.0.1 from its server). |
| Assets | Iframe/video overlay inside the app, preloaded on Present. | Web-app-only, instant to show, and the app fully controls it. | Popup window the app opened (it can focus and close it). No extension, no local helper. |
| Deck | React deck driven by one `deck.ts` (slides + assets registry). | Easiest to build, and it gives us titles/keywords for intent resolution. | None needed for MVP. Upload/import is post-MVP. |
| Confirmations | No confirmation card on any tool. | Every action is an instantly reversible view change in our own app. A card mid-pitch kills the demo. | If the validator objects for `open_asset`: declare one and switch "Asks first" off in VoiceOS settings. |

## 2. Overview

```
 Presenter's voice
        │
 ┌──────▼───────────────────────── VoiceOS app ──────────────────────────┐
 │ mic → ASR → wake-word gate → committed turn                           │
 │                 │                                                     │
 │   (1) transcript hook ──► our adapter (500 ms budget)                 │
 │                 │           handled / block / {} / additionalContext  │
 │   (2) fast-intent selector (600 ms)  ┐ race, one wins                 │
 │   (3) VoiceOS agent (LLM)            ┘                                │
 │                 │ tools/call                                          │
 └─────────────────┼─────────────────────────────────────────────────────┘
                   │ MCP over stdio
        ┌──────────▼──────────┐   ws://127.0.0.1:4317/bridge
        │ integration/server.ts│◄────────────────────────────┐
        │ (adapter: tools,     │  dispatch → result          │
        │  hooks, state mirror)│  ◄ state pushes             │
        └──────────────────────┘                             │
                                              ┌──────────────▼─────────────┐
   keyboard / clicker / phone remote ───────► │ stage-server (Bun)         │
                                              │ session state, dispatch(), │
                                              │ name resolver, undo stack, │
                                              │ session log (JSONL)        │
                                              └──────────────┬─────────────┘
                                                             │ ws://127.0.0.1:4317/stage
                                              ┌──────────────▼─────────────┐
                                              │ web app (Vite + React)     │
                                              │ deck, asset overlay, HUD,  │
                                              │ acks every command         │
                                              └────────────────────────────┘
```

**Three processes.** VoiceOS spawns the adapter. We start the stage server and the web app.

**Where state lives.** The stage server is the only authority: deck outline, current slide,
open asset, media state, undo stack, last heard utterance, connection status. Every change
goes through one function, `dispatch(command, source)`, whatever the source (VoiceOS tool,
hook, keyboard, remote). The web app renders and acks. The adapter keeps an in-memory mirror
of state (pushed over the bridge socket) so the hook can answer inside its budget with no
network hop.

**Adapter ↔ stage server** (`/bridge`, both ours): `dispatch {id, type, args, source, heard}`
→ `result {id, ok, state | error}`; the server pushes `state {...}` on every change, which
feeds the hook mirror and the live intent choices. The web app side is section 8.

## 3. End-to-end flows

Each spoken command can take one of three paths. Our hook sees the turn first and picks.

| Path | When | Added latency after ASR commits |
|---|---|---|
| A. Hook handles it | Whole utterance matches a fixed pattern ("next slide", "go back") | ~10–60 ms |
| B. Fast intent | Short, one action, names a known slide/asset | up to 600 ms selection + ~50 ms (needs the fast-intent rollout; unverified for us) |
| C. Agent | Anything fuzzy or indirect | est. 1–3 s (unverified) |

ASR commit time (end of speech to final transcript) sits in front of all three: est.
0.3–1.0 s, unverified. Measure in S2.

**"Next slide" (path A)**

| Hop | Est. |
|---|---|
| End of speech → VoiceOS commits the turn | 300–1000 ms |
| VoiceOS → `voiceos_hook_transcript` over stdio | < 5 ms |
| Normalize, match `NEXT`, send `dispatch` on the bridge socket | 1–3 ms |
| Stage server → web app `cmd`, React paints the slide | 20–50 ms |
| `ack` → `result` → hook returns `{decision: "handled"}` | 2–5 ms |

The agent never runs. If the hook is slow or down it fails open, and the same phrase is
caught by the `next_slide` fast intent, then by the agent.

**"Let's pull up the metrics" (path B, falls to C)**

| Hop | Est. |
|---|---|
| End of speech → committed turn | 300–1000 ms |
| Hook: not a fixed pattern, but it names asset alias "metrics" → return `{}` untouched | < 5 ms |
| Fast-intent selector picks `open_asset {asset: "Metrics"}` from the live choice list | ≤ 600 ms |
| `tools/call` → adapter → stage server resolves name → web app shows the preloaded iframe | 20–60 ms |
| `ack` → result | 2–5 ms |

The hook must return `{}` here on purpose: per the docs, a turn with transcript-hook context
or rewrites is not eligible for fast intents. If the selector abstains, the agent picks the
tool from its description (est. 1–3 s).

**"I'll now go over our numbers" (path C).** No slide or asset is named, so the hook returns
`additionalContext` (section 6) and the agent infers `open_asset`. This line only reaches us
at all if it contains a wake word. See section 4.

## 4. Listening model

What the app bundle shows (obfuscated code, so treat as likely, not certain): custom wake
words are a comma-separated setting added to the default; they are matched by regex against
partial and committed transcripts and also sent to the recognizer as keyterms; there is a
"wake word detected but no command followed it" log, so the command is the text **after**
the wake word; turns with no wake word are dropped.

**Recommended: hands-free Agent mode, in two steps.**
1. **Baseline (works today):** double-tap the Agent shortcut when Present starts; speak
   "VoiceOS, next slide". Pick a wake word that sounds natural on stage if a custom one works.
2. **Natural speech (if S3 passes):** add lead-ins presenters already say as wake words:
   `let's`, `okay`. Then "Let's move on to the next slide", "Okay, let's go back to the
   presentation" and "Let's play the demo" work with no command voice at all.
   The cost is that "let's talk about the team" also opens a turn. Our transcript hook
   absorbs those: if the turn has no command word, slide title, or asset alias, it returns
   `{decision: "block"}` with no response text, so the agent never runs and nothing shows.

**Outcomes of spike S3 and what the plan becomes:**

| S3 result | Plan |
|---|---|
| Lead-in wake words fire reliably, low false-fire rate on a read-aloud pitch paragraph | Ship step 2. Demo script uses "let's …" lines. |
| They work but misfire often, or need the word at the very start | Keep one short custom wake word (a stage-manager name). Script the demo around it. |
| Custom wake words don't work at all | "VoiceOS, …" baseline. |
| Hands-free agent mode itself is unreliable (drops, time limit) | Push-to-talk Agent shortcut on a clicker key/foot pedal, plus keyboard. |

**Not recommended for MVP:** hands-free dictation + `dictation` hook (route 3). The hook has
a 250 ms budget and only fires while a listed app is frontmost, and the bundle has a
"recording hit 20-minute limit, auto-stopping and submitting" path that suggests dictation
text arrives at stop, not per utterance. Unverified; S6 checks it in 10 minutes because a
per-utterance result would give us true ambient listening. Own STT (route 4) is the stretch
"ambient lane" in section 6. It plugs into the same `dispatch`, so nothing above changes.

The vision says the mic starts on "Present". VoiceOS has no API we know of to start
hands-free mode from a web page (unverified), so for MVP the presenter double-taps the
shortcut once after clicking Present. The web app shows "Listening: connected / not heard yet".

### Voice pipeline: mic to action

```
mic → VoiceOS ASR (theirs, opaque) → wake-word gate → committed turn text
    → our transcript hook: normalize → mishear map → classify
        → fixed pattern → dispatch                      (we act; no model)
        → not a command → block                         (nobody acts)
        → otherwise     → fast-intent selector / agent → tools/call → resolver → dispatch
```

The only text we ever see is (1) the agent-mode transcript in the `transcript` hook, (2) tool
arguments, (3) the `turnComplete` receipt, and (4) dictation text in the `dictation` hook if
S6 works. Everything we do for quality happens on that text.

**Transcription quality levers, in order of payoff**

| Lever | What to do |
|---|---|
| Mic | Headset or lavalier set as the VoiceOS input. Matters more than anything below. |
| Naming | Short, distinct, common-word names for assets and slides ("Metrics", "Demo", "Pricing"). Avoid near-homophones and invented product spellings as command targets. |
| `asr.vocabulary` | Product name and any unusual asset/slide terms, most important first. Agent-mode only. The host takes ~10 terms / 1 KiB across **all** enabled apps (bundled Apple Music declares 40), so disable other integrations on the demo machine. Static: edit the manifest and Reload when the deck changes. |
| Wake words as keyterms | The bundle sends wake words to the recognizer as keyterms, so a chosen wake word should be recognized better than an arbitrary word. Unverified. |
| Mishear map | `integration/mishears.json`: `{"matrix": "metrics", "necks slide": "next slide", "nextflight": "next slide"}`. Applied in `normalize()` before pattern matching and in the resolver. Fill it from rehearsal logs, not guesses. |
| Aliases | Each asset lists the words people actually say for it ("numbers", "the sheet", "KPIs"). |
| Resolver thresholds | Exact/alias match → act. Fuzzy match (token overlap + edit distance) with one clear winner → act. Tie or weak best match → do nothing and say so in the "heard" pill. |

**Low confidence.** VoiceOS gives us no confidence score (the documented hook input is
`transcript` and `frontmostApp`; check the real payload in S4 for anything more). So
confidence is ours to estimate from the text: how well it matches a pattern or a registered
name. The rule is asymmetric: a missed command costs a repeat or a key press, a wrong one is
visible to the room, so when unsure do nothing, show `heard: "…" → nothing`, and let the
presenter repeat. Undo covers what slips through.

**Latency budget** (target: fixed nav under 1 s from end of speech, open-asset under 1.5 s)

| Stage | Est. | Ours to tune? |
|---|---|---|
| End of speech → committed turn (endpointing + ASR final) | 300–1000 ms | No. Measure in S2. Short commands and a clean pause after them help. |
| Hook call + normalize + classify | < 10 ms | Yes. No network, no model, state from the in-memory mirror. |
| Fast-intent selection | ≤ 600 ms | Partly: short utterances, clear intent descriptions, small choice lists. |
| Agent turn | 1–3 s | Partly: terse context, one obvious tool. Avoid this path for anything scripted. |
| Tool call → dispatch → paint → ack | 20–60 ms | Yes. Persistent sockets, assets preloaded. |

Log `t_hook`, `t_tool`, `t_dispatch`, `t_ack` on every turn so the session log gives real
per-path numbers (we can't timestamp end of speech; use a stopwatch or screen recording in S2).

## 5. VoiceOS integration

**Surfaces used**

| Surface | Use |
|---|---|
| Tools (8) | The action set. Declared in the manifest, implemented in `server.ts`. |
| Fast intents (9) | Short nav/open/play commands, with live choices for slide titles and asset names. |
| `transcript` hook | First look at every turn: handle fixed patterns, block non-commands, add live context for fuzzy ones. |
| `turnComplete` hook | Write transcript + tools used to the session log (for rehearsal replay). |
| `asr.vocabulary` | Asset and product names (section 4). |
| MCP `instructions` | Global behavior rules for the agent (bundled `claude-code` does this; unverified that third-party instructions reach the agent). |
| Glance card | One `header` block per result ("Slide 4 of 12 · Pricing"), mainly so `bun verify.ts` passes. |

Not used: confirmations, background tools, widgets, reminders, `preToolUse`/`postToolUse`.

**Tools**

| Tool | Class | Fast intent | Hook pattern (path A) |
|---|---|---|---|
| `next_slide` | reversible nav (treated as read) | `next_slide` | yes |
| `previous_slide` | reversible nav | `previous_slide` | yes |
| `go_to_slide` | reversible nav | `go_to_slide_number`, `go_to_slide_topic` | number form only |
| `open_asset` | acting per the docs ("opens"), but reversible and in-app; no confirmation | `open_asset` | no |
| `close_asset` | reversible nav | `back_to_deck` | yes |
| `play_demo` | media transport (docs count play/pause as reads) | `play_demo`, `pause_demo` | yes |
| `get_state` | read | none | no |
| `undo_last` | reversible nav | `undo_last` | yes |

Handler rules: validate again in code; resolve names on the stage server (section 6); throw
an MCP error on any failure (unknown asset, last slide, page not connected) with a message
that lists valid choices; return terse JSON (`{ok, slide: {number, title}, total, asset}`) so
any narration is short. Drop a duplicate of the same command within 1.5 s.

**Live choices.** On `hello` and on deck change the adapter calls `registeredTool.update`
with `_meta["voiceos/intent-slot-values"]`: `{slide: [titles]}` on `go_to_slide` and
`{asset: [names]}` on `open_asset`. Limit is 30 strings per slot, and an oversized list
disables the whole intent, so cap slide titles at 30 (section starts first).

**Draft `integration/voiceos.integration.json`**

```json
{
  "schemaVersion": 1,
  "id": "dev.terminalx.stage-manager",
  "version": "0.1.0",
  "name": "Stage Manager",
  "summary": "Listens during a presentation and runs your slides, assets and demo by voice.",
  "publisher": { "id": "pub_terminalx", "name": "TerminalX team" },
  "runtime": { "kind": "local-mcp", "command": "bun", "args": ["server.ts"] },
  "permissions": [{ "kind": "transcript", "scope": "agent" }],
  "hooks": { "transcript": {}, "turnComplete": {} },
  "asr": { "vocabulary": ["Stage Manager", "metrics sheet", "demo"] },
  "tools": [
    { "name": "next_slide", "title": "Next slide",
      "description": "Advance the live presentation to the next slide. Use when the presenter says next slide, move on, moving on, keep going, or let's continue. Not for a named or numbered slide (use go_to_slide).",
      "inputSchema": { "type": "object", "properties": {
        "count": { "type": "integer", "minimum": 1, "maximum": 5, "description": "How many slides to advance. Default 1." } } } },
    { "name": "previous_slide", "title": "Previous slide",
      "description": "Go back one slide in the live presentation. Use when the presenter says previous slide, go back a slide, or back one. Not for leaving an open asset (use close_asset) and not for reversing a mistake (use undo_last).",
      "inputSchema": { "type": "object", "properties": {} } },
    { "name": "go_to_slide", "title": "Go to slide",
      "description": "Jump to a specific slide by number or by topic. Use when the presenter says go to slide 5, jump to the pricing slide, back to the roadmap, or skip to the team section. Pass number for a slide number, otherwise pass slide with the title or topic as spoken.",
      "inputSchema": { "type": "object", "properties": {
        "slide": { "type": "string", "description": "Slide title or topic as spoken, e.g. pricing. Matched against the deck outline." },
        "number": { "type": "integer", "minimum": 1, "description": "1-based slide number." } } } },
    { "name": "open_asset", "title": "Open asset",
      "description": "Show a registered asset (spreadsheet, demo page, video, image) on screen over the slides. Use when the presenter says pull up, open, show, bring up, or let's look at something that is not a slide, or announces they will go over it now, e.g. I'll now go over our metrics. Not for slides (use go_to_slide).",
      "inputSchema": { "type": "object", "required": ["asset"], "properties": {
        "asset": { "type": "string", "description": "Asset name or alias as spoken, e.g. metrics. Matched against the registered assets." } } } },
    { "name": "close_asset", "title": "Back to slides",
      "description": "Close the asset on screen and return to the slide that was showing. Use when the presenter says close that, back to the presentation, back to the slides, or that's it here.",
      "inputSchema": { "type": "object", "properties": {} } },
    { "name": "play_demo", "title": "Play demo",
      "description": "Play, pause or restart the demo or video. Use when the presenter says play the demo, start the video, roll it, pause, or restart. Opens the demo asset first if it is not on screen.",
      "inputSchema": { "type": "object", "properties": {
        "action": { "type": "string", "enum": ["play", "pause", "restart"], "description": "What to do. Default play." },
        "asset": { "type": "string", "description": "Which demo or video, if the presenter names one. Default: the asset on screen, else the deck's main demo." } } } },
    { "name": "get_state", "title": "Presentation state",
      "description": "Read the current slide, the deck outline, the registered assets and what is on screen. Use before acting when the request refers to something you cannot identify, or when the presenter asks where we are or what is next.",
      "inputSchema": { "type": "object", "properties": {} } },
    { "name": "undo_last", "title": "Undo",
      "description": "Reverse the last presentation action and restore what was on screen before it. Use when the presenter says undo, undo that, not that one, or wrong slide.",
      "inputSchema": { "type": "object", "properties": {} } }
  ],
  "intents": [
    { "name": "next_slide", "tool": "next_slide", "description": "Advance one slide. Not for a named or numbered slide.",
      "utterances": { "en": ["next slide", "move on to the next slide", "moving on", "next one please"] },
      "response": { "en": "Next slide." } },
    { "name": "previous_slide", "tool": "previous_slide", "description": "Go back one slide.",
      "utterances": { "en": ["previous slide", "go back a slide", "back one slide"] },
      "response": { "en": "Previous slide." } },
    { "name": "go_to_slide_number", "tool": "go_to_slide", "description": "Jump to a slide by its number.",
      "utterances": { "en": ["go to slide {number}", "jump to slide {number}", "slide {number} please"] },
      "slots": { "number": { "type": "number", "required": true } },
      "response": { "en": "Slide {number}." } },
    { "name": "go_to_slide_topic", "tool": "go_to_slide", "description": "Jump to a slide by its title. Only for a title in the list.",
      "utterances": { "en": ["go to the {slide} slide", "jump to {slide}", "back to the {slide} slide", "skip to {slide}"] },
      "slots": { "slide": { "type": "enum", "valuesFrom": "tool", "required": true } },
      "response": { "en": "{slide}." } },
    { "name": "open_asset", "tool": "open_asset", "description": "Show a registered asset on screen. Only for an asset in the list.",
      "utterances": { "en": ["pull up the {asset}", "open the {asset}", "show the {asset}", "bring up {asset}", "let's look at the {asset}"] },
      "slots": { "asset": { "type": "enum", "valuesFrom": "tool", "required": true } },
      "response": { "en": "{asset}." } },
    { "name": "back_to_deck", "tool": "close_asset", "description": "Close the asset on screen and return to the slides.",
      "utterances": { "en": ["back to the presentation", "go back to the slides", "close that", "close it"] },
      "response": { "en": "Back to slides." } },
    { "name": "play_demo", "tool": "play_demo", "description": "Start playing the demo or video.",
      "utterances": { "en": ["play the demo", "start the demo", "play the video", "roll the demo"] },
      "fixedArgs": { "action": "play" }, "response": { "en": "Playing." } },
    { "name": "pause_demo", "tool": "play_demo", "description": "Pause the demo or video.",
      "utterances": { "en": ["pause the demo", "pause the video", "pause it"] },
      "fixedArgs": { "action": "pause" }, "response": { "en": "Paused." } },
    { "name": "undo_last", "tool": "undo_last", "description": "Reverse the last presentation action.",
      "utterances": { "en": ["undo that", "undo", "wrong slide, undo"] },
      "response": { "en": "Undone." } }
  ]
}
```

**Things in this manifest I'm not sure validate. Run `bunx @voiceos/integration-sdk validate` first.**
- `hooks` and the `transcript` permission are documented on the Hooks page but missing from
  the Manifest reference tables. Bundled `claude-code` handles `voiceos_hook_transcript`
  with no `hooks` block at all (it takes one `payload_json` string argument), so bundled apps
  may be special-cased. Follow the Hooks page and use `defineHooks`; S4 confirms.
- `open_asset` with no `confirmation`: docs say tools that "open" must declare one. Bundled
  `googledocs_open` and `music_play` declare none, so the validator likely allows it. Unverified.
- No `network` permission is declared for `127.0.0.1`. Bundled `manus` and `cue` call
  127.0.0.1 without listing it. Unverified for folder installs; S1 checks.
- `go_to_slide` has two optional inputs and the handler requires one of them. Legal by the
  slot rules as written. If the selector misbehaves, split into two tools.
- Whether `verify.ts` expects hook tools to be absent from `tools[]`, and whether intent
  `response` text is spoken aloud. Check in S2/S4.

## 6. Agent prompting

**What goes where**

| Place | Content | Changes |
|---|---|---|
| Tool descriptions | What the tool does, the phrasings presenters use, and what it is *not* for. | Never (static) |
| Intent utterances | 3–5 natural examples per intent. They are examples for a model, not an exact-match list. | Never |
| Live slot values | Slide titles and asset names. | On deck load |
| MCP `instructions` | Stage behavior rules (below). | Never |
| Hook `additionalContext` | Current slide, outline, assets, what's on screen, last action. Only on path C turns. | Every turn |
| Stage server resolver | Final say on which slide/asset a string means. Code, not prompt. | n/a |

**MCP `instructions` (server init)**

```
Stage Manager controls a live presentation in front of an audience. The speaker is presenting,
not chatting with you. When a request maps to a presentation action, call the tool at once.
Never ask a follow-up question and never ask for confirmation. If you cannot tell what is
meant, call get_state once; if it is still unclear, do nothing. Keep any reply under five
words. Ignore speech that is addressed to the audience and is not about what is on screen.
```

**Hook `additionalContext` template (target under 1,500 characters)**

```
[Stage Manager: live presentation in progress]
On screen: slide 4 of 12, "Traction". No asset open.
Outline: 1 Title · 2 Problem · 3 Solution · 4 Traction · 5 Pricing · 6 Roadmap · 7 Team · 8 Ask
Assets: "Metrics" (spreadsheet; also called numbers, the sheet, KPIs) · "Demo" (video; also
called the product demo, walkthrough)
Last action: go_to_slide 4 (12 s ago).
The speaker is presenting to a room. If this is a request to change what is on screen, call
one Stage Manager tool now, using the titles and asset names above. "Back to the
presentation" means close_asset. If it is not a request, do nothing and reply with nothing.
```

Only titles, asset names and aliases go in, each length-capped and stripped of newlines.
Never slide body text, speaker notes or asset page contents (section 7).

**Hook decision order** (all in the adapter, from the mirrored state, no network):

```
if no active Present session            → {}            (we are invisible outside a pitch)
t = normalize(transcript)               # lowercase, strip wake word, strip lead-ins
                                        # ("okay", "so", "let's", "and now", "please"),
                                        # apply the mishear map
if t is a backchannel ("okay", "um")    → block, silent
if media is playing and t is not pause/close/undo → block, silent       (media guard)
if t fully matches a fixed pattern      → dispatch, return handled      (path A)
if t has no command word, slide title or asset alias → block, silent    (not a command)
if t is short and names a slide/asset   → {}                            (path B, then C)
else                                    → { additionalContext }         (path C)
```

Fixed patterns match the **whole** normalized utterance, never a substring, so "we won't go
to the next slide yet" does not fire. Budget is 500 ms shared across integrations; ours
should return in under 50 ms.

**Misheard or ambiguous commands** (quality levers are in section 4)
- **Resolver in code.** The stage server has the final say on which slide/asset a string
  means. A tie or weak match → no action, and the tool throws "Ambiguous: Metrics sheet or
  Metrics chart?"
- **Visible "heard" pill** in the web app: `heard: "pull up the metrics" → Metrics` for 2 s,
  a different color when nothing was done.
- **Undo everywhere.** Every command pushes the prior view on a stack. "Undo that" or `Z`.
- **Honest failures.** "Next" on the last slide, unknown asset, or page disconnected return
  errors, never fake success (the docs require this, and it stops double actions on retry).
- **Rehearsal loop.** Log every transcript, hook decision, tool call and ack to a local
  `sessions/<ts>.jsonl`. Rehearse once, then replay the log through changed patterns,
  aliases and the mishear map offline (voxsolve's replay idea).

**Stretch: ambient lane (our own intent model).** A continuous transcript source (dictation
hook if S6 passes, else Web Speech API in the page, else Deepgram as in voxsolve) feeds
committed utterances to Claude Haiku (`claude-haiku-5-5`) with the same context block and a
one-line reply protocol: `NEXT`, `PREV`, `GOTO <n>`, `OPEN <asset-id>`, `CLOSE`, `PLAY`,
`PAUSE`, `NONE`. voxsolve measured a line protocol at roughly half the latency of JSON tool
calls. The prompt must default to `NONE`: a wrong slide change mid-pitch costs more than a
missed one. Output is validated in code and goes through the same `dispatch`.

## 7. Prompt injection and safety

The agent acts on text, and most of the text in a live pitch is not the presenter's.

| Untrusted source | How it reaches a model or an action |
|---|---|
| Anyone in the room speaking | The mic. VoiceOS does no speaker verification that we know of (unverified). |
| Demo video/audio through the speakers | The mic again. A video that says "next slide" or "VoiceOS, …" is a spoken command. |
| Deck and slide text | Titles and aliases go into `additionalContext`, live intent choices and tool results. |
| Asset page contents (Sheets, demo pages) | Only if we ever read them back. We don't. |
| Tool results | The agent reads them. Ours carry only our own IDs, titles and numbers. |
| Other installed integrations | Their hooks see the same transcripts and can rewrite them or add context before the agent runs; their tools sit beside ours in the agent's tool list. |

**The serious risk is outside our integration.** A VoiceOS install can have
`codingAgentDangerouslyBypassPermissions = true` and every native action toggle on (check yours)
(`openApp`, `editText`, `insertText`, `controlPlayback`, `createPrompt`, `reminders`). The
VoiceOS agent that hears the room is the same agent that can start a coding agent with
permission prompts bypassed. So a sentence from an audience member, a line of audio in a
demo video, or text another integration injects into the turn could run commands and edit
files on the laptop, with nobody approving. Our tools being harmless does not help: the
attack never touches them.

**Mitigations, with a verdict on each**

| Mitigation | Verdict |
|---|---|
| Tools take only registered slides/assets; never URLs, file paths or shell | **Adopt.** No tool has a URL or path parameter. `slide`/`asset` strings are only ever looked up in the registry the web app sent in `hello`; the result is an ID. Stretch hardening: publish the names as a JSON Schema `enum` in the live tool schema (unverified that VoiceOS honors a live schema narrower than the manifest). |
| No asset or page content fed back to a model | **Adopt.** Context and results contain titles, names, aliases, numbers. Cap each at 60 chars, strip newlines and markup. No slide bodies, notes, sheet cells or page text. |
| Every action validated in code | **Adopt.** Stage server checks type, range and registry membership, and only executes the seven command types. A model can pick the wrong slide; it cannot do anything else through us. |
| Undo | **Adopt.** Limits the damage of a wrong-but-valid action to a second of confusion. |
| Ignore input while the demo plays | **Adopt as a media guard** in the hook: while media is playing, block every turn except whole-utterance pause/close/undo. Blocked turns never reach the agent, so this also stops video audio from reaching other integrations. Keyboard still works. |
| Hooks never forward transcripts off the machine | **Adopt.** Adapter and stage server bind to 127.0.0.1, declare no `network` permission, and write logs to local disk only. The ambient lane (stretch) would break this by sending transcripts to an LLM API; it needs an explicit team decision and a line in the integration summary. |
| Block non-commands during a session | **Adopt, with a caveat.** The hook blocks any turn that is not presentation-shaped, which keeps most stray speech away from the agent and every other tool. But hooks fail open: if ours is slow, crashed or toggled off, the turn proceeds. It reduces exposure; it is not a security boundary. The settings below are. |
| Stage server accepts only local clients | **Adopt.** Bind 127.0.0.1, check the `Origin` header on the web socket, and require a random token the web app and adapter read from a local file, so another web page open in the browser can't drive the deck. |

**Recommended settings for the demo machine** (the team changes these in VoiceOS; I have
not touched them):
1. Turn `codingAgentDangerouslyBypassPermissions` **off**, and disable or uninstall the
   coding-agent integrations (Claude Code, Cue, Manus, Grok Bot) for the demo.
2. Turn the native action toggles **off**: `openApp`, `editText`, `insertText`,
   `controlPlayback`, `createPrompt`, `reminders`. The pitch needs none of them.
3. Disable every other integration, and switch off **Transcript access** for any that stay.
   This also frees the ASR vocabulary budget.
4. Leave our tools' "Asks first" off, and leave it **on** for anything else still enabled.
5. Best: run the demo from a separate macOS user account with a fresh VoiceOS profile that
   has only Stage Manager installed, no repos checked out and no logged-in work accounts.
6. Use a directional or headset mic and keep speaker volume moderate, so less room and
   playback audio reaches the recognizer.
7. Restore the usual settings after the demo. Until 1–3 are done, don't run hands-free mode
   in a room with other people talking.

## 8. Web app contract (for the frontend owner)

The web app owns rendering. It must do exactly this; everything else is its own business.

Connect to `ws://127.0.0.1:4317/stage?token=<token>` when the presenter clicks Present.

| Direction | Message | Meaning |
|---|---|---|
| web → server | `hello {deck: {slides: [{id, title, keywords?}], assets: [{id, name, aliases?, kind, demo?}]}, state}` | Starts the session. `title`/`name` are what people will say aloud; keep them short. URLs stay in the web app and are never sent. |
| server → web | `cmd {seq, type, args, source, heard}` | Apply it. Types and args: `NEXT {count}`, `PREV {}`, `GOTO {slideId}`, `OPEN {assetId}`, `CLOSE {}`, `MEDIA {action: play\|pause\|restart, assetId?}`, `UNDO {}`. `heard` is the spoken text, for the on-screen pill. |
| web → server | `ack {seq, ok, state, error?}` | Sent after the change is painted, within 1.5 s. `ok: false` with `error` if it could not be applied. |
| web → server | `local {type, args}` | Any keyboard/clicker/mouse navigation, so the server's state stays true. The server answers with a normal `cmd`. |
| both | `ping` / `pong` every 2 s | Show a "Disconnected" banner when it drops; reconnect and resend `hello`. |

`state` is always `{slideId, slideNumber, total, openAssetId | null, media: "idle" | "playing" | "paused"}`.

Behavior the voice side relies on:
- Assets are preloaded hidden on Present so `OPEN` is a visibility change, and the Present
  click is the user gesture that lets `MEDIA play` start with sound.
- `MEDIA` must report `playing`/`paused`/`idle` truthfully, including when a video ends. The
  media guard in section 7 depends on it.
- Keyboard fallback always works: `→`/`←`, `1–9` open asset n, `Esc` close, `Space`
  play/pause, `Z` undo.
- A small "heard" pill: `heard` text plus what was done, 2 s, a different color for "nothing".
- How an asset is shown (iframe, `<video>`, popup the app opened) is the frontend's choice.
  Recommendation: self-hosted `<video>` for the demo, publish-to-web/`/preview` embed URLs
  for Sheets (the `/edit` URL may refuse framing; S7).
- Run the browser fullscreen on an extended display so VoiceOS notch cards stay on the laptop.

Sparsh ships a stage-server stub and a CLI (`bun stage send NEXT`) on day one, so the web app
can be built and tested without VoiceOS.

## 9. Spikes for the first hour, in order

| # | Spike (≈15 min each) | Pass looks like | If it fails |
|---|---|---|---|
| S0 | Finish VoiceOS onboarding/sign-in on the demo laptop. `bunx @voiceos/integration-sdk init`, install from folder. | Scaffold tool callable by typed and spoken request. | If the SDK package isn't public, copy the structure of a bundled integration by hand. |
| S1 | One tool `next_slide` whose handler opens a WebSocket to a Bun server on `127.0.0.1:4317` and logs. | Server logs the call. | Add `{kind: "network", domains: ["127.0.0.1", "localhost"]}`; then host the socket inside `server.ts`; then `remote-mcp` via tunnel. |
| S2 | Hands-free Agent mode: say "VoiceOS, next slide" 10 times, then leave it on for 15 minutes and repeat. Log timestamps. | ≥ 9/10 fire; note median speech-end → tool-call time; session survives 15 min; note whether replies are spoken and where the notch shows. | Push-to-talk on a clicker key. Mute/disable spoken replies in settings. |
| S3 | Add wake words `let's`, `okay` in VoiceOS settings. Say the 5 vision lines, then read a pitch paragraph aloud. | Vision lines open turns; note false-fire count and whether the word must come first. | See the outcome table in section 4. |
| S4 | Declare the `transcript` hook. Return `handled` for "next slide", `additionalContext` otherwise. | Validator accepts the manifest; `handled` suppresses the agent; context visibly changes the agent's choice; note whether the transcript includes the wake word. | Drop the hook: rely on fast intents + agent, and put outline/assets in `get_state` and tool descriptions. |
| S5 | Add the `next_slide` and `open_asset` intents with live choices. | Clearly faster than the agent path (rollout is server-gated, so it may simply not be on). | Path A covers nav; everything else takes path C. Widen the fixed patterns. |
| S6 | `dictation` hook with `apps: ["com.google.Chrome"]`, hands-free dictation, Chrome frontmost. | Hook fires per utterance while still recording. | Ambient lane uses Web Speech API or is dropped. |
| S7 | In a bare page: iframe the real metrics sheet, play a video with sound after one click, open/close a popup. | All three work in Chrome. | Sheet → screenshot or published chart; video → muted autoplay; popup → allow-list localhost. |

S0–S2 gate everything. S3–S5 decide how natural the demo sounds. S6–S7 can run in parallel.

## 10. Build order

Hour 0: agree section 8 with the frontend owner. Then the two sides don't block each other.

**Voice side (Sparsh), in order**
1. Demo-machine settings from section 7, then spikes S0–S2.
2. Stage server: state, `dispatch`, registry resolver, undo, ack timeout, token, JSONL log,
   plus the stub CLI for the frontend.
3. Adapter: 8 tools → bridge socket → `dispatch`. Milestone: a typed VoiceOS request, then a
   spoken "VoiceOS, next slide", moves a slide.
4. Transcript hook: normalize, fixed patterns, block, media guard, `additionalContext` (S4).
5. Fast intents with live choices (S5). Wake-word lead-ins (S3).
6. Quality pass: rehearse the pitch twice, read the log, fill aliases and the mishear map,
   tune patterns, record per-path latency.
7. Stretch: S6 and the ambient lane, `turnComplete` replay tooling, phone remote.

**Frontend (teammate):** deck + Present mode + contract client, then asset overlay and media,
then heard pill, keyboard fallback and banner. S7 belongs here.

**Anyone free:** the pitch deck, the sheet, the demo video and the demo script.

## 11. Risks and demo fallback

| Risk | Mitigation |
|---|---|
| Wake word needed, so speech sounds like commands | S3 lead-in wake words; otherwise a stage-manager name and a script written around it |
| Fast intents not rolled out to our account | Path A handles fixed nav in the hook; agent handles the rest |
| Agent replies aloud or shows cards over the pitch | Extended display; terse `instructions`; disable spoken replies; hook `block` for non-commands |
| Room or video audio drives the agent, including a coding agent with permissions bypassed | Demo-machine settings in section 7 before any hands-free use; media guard; hook blocks non-commands |
| False trigger mid-sentence | Whole-utterance patterns, duplicate drop, heard pill, undo, `Z` key |
| Venue noise / second speaker | Headset or lavalier mic as VoiceOS input; rehearse in the room |
| Sheet or demo site refuses to embed | Decided in S7; self-hosted video and published embed URLs |
| VoiceOS or the adapter dies on stage | Keyboard/clicker path needs only the web app + stage server; banner shows the state |
| Hands-free session times out mid-pitch | Measured in S2; re-arm with a double-tap; keep the pitch under the limit |
| Other integrations steal the turn or the ASR vocabulary budget | Disable every other integration on the demo laptop |

**Demo fallback ladder:** natural lead-ins → explicit wake word → push-to-talk key → typed
request in VoiceOS → keyboard/clicker. Each step down needs no code change, and a teammate at
the laptop can cover with the keyboard without the audience noticing.

## 12. Open questions for the team

1. Product name, and the wake word if lead-ins fail (something speakable and unlike pitch vocabulary).
2. What the judged demo shows: which deck, which sheet, which demo video? Stream D needs this in hour 1.
3. Is it acceptable that the presenter double-taps a shortcut after clicking Present, or do we want to investigate starting hands-free mode programmatically?
4. Which laptop runs the demo, and which mic? It needs VoiceOS signed in and every spike rerun on it.
5. Do we want the ambient lane (paid Haiku calls, an API key) in scope, or only if the MVP is done early?
6. Does anyone have a contact at VoiceOS to confirm the fast-intent rollout and custom wake-word behavior?
