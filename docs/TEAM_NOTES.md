# Decklin: team notes (internal)

Working notes from the hackathon. The public overview is the root [README](../README.md).


TerminalX26 hackathon project: a voice-controlled pitch assistant.

A personal AI stage manager for presenters. You talk; your slides, sheets and demo follow.
The vision is in [`PROJECT_VISION.md`](PROJECT_VISION.md). The full plan is in
[`docs/ARCHITECTURE_PLAN.md`](ARCHITECTURE_PLAN.md).

## Who's working on what

| Area | Owner | Where | Status |
|---|---|---|---|
| **Voice + agent** | Sparsh | `voice/`, `src/components/stage/voice-bridge.tsx` | Done: wake word, VoiceOS push-to-talk, app switching, voice edits routing |
| **Web app** | Kenny | `src/app/`, `src/components/surfaces/` | Done: home, Studio, Present |
| **Deck drafting + live edits** | Andy | `src/lib/deck-builder/`, `src/lib/live-edit/`, `src/components/editor/` | Done: AI deck drafts, canvas editor, voice/typed edits with undo/redo |
| **Session notes** | Parth | `src/lib/session/`, `src/app/api/notes`, `/notes/[sessionId]` | Done: room transcript → notes, follow-up email, deck fixes |
| **Slide transitions, branding** | Mahek | `public/decklin-logo.png`, `feat/slide-transitions` | Logo done; transitions on a branch |
| **Demo video** | Parth, Sparsh | `demo-video/` | In progress |


### Session notes (`src/lib/session/`)
VoiceOS only passes along speech addressed to it, so notes need a second listener. Present mode
records the room through Deepgram (Chrome's speech recognition as fallback), stamps every finished
sentence with the slide that was on screen, and saves the session. Ending the presentation opens
`/notes/<id>`, which writes itself up on arrival: one Claude pass turns the tagged transcript into
a summary, points per slide, questions with the unanswered ones flagged, objections, commitments,
and a follow-up email draft. The transcript is also downloadable as a timestamped text file.

Needs `DEEPGRAM_API_KEY` (a Member-or-higher key: the browser gets a short-lived token, never the
key) alongside the existing `TERMINALX26_API_KEY`, which the notes pass uses. Press `T` in present
mode for the live transcript, which is a debugging view; the corner pill toggles recording.

### Sparsh: voice + agent (`voice/`)
Everything from the presenter's voice to a change on screen:
- The **VoiceOS integration**: tools the VoiceOS agent calls (`next_slide`, `go_to_slide`,
  `open_asset`, `play_demo`, …) and the transcript hook that handles plain commands
  ("next slide") instantly, without the AI.
- **Agent prompting**: how the agent reads natural speech in context (current slide, slide
  titles, asset names) and when it should do nothing.
- **Transcription quality**: wake words, vocabulary hints, mishears, latency.
- **Safety**: tools only accept known slide/asset names, nothing leaves the laptop, and voice is
  ignored while the demo plays (except pause, close, undo).
- The **stage server** that owns "what's on screen" and talks to the web app.

### Frontend: the web app
The real deck UI. The voice side only needs the web app to speak the WebSocket contract in
[plan section 8](ARCHITECTURE_PLAN.md#8-web-app-contract-for-the-frontend-owner):
receive `cmd` messages, render them, and report state. (Built: `src/components/stage/voice-bridge.tsx`.)
`voice/stage-manager/deck.html` is the original throwaway stand-in. Use it as a reference, and
replace it.

## Web app: Decklin (repo root)

Next.js app by the frontend team. Next.js web application for authoring/importing presentations, binding external browser assets (spreadsheets, demos, URLs, videos), and running hands-free live sessions via VoiceOS / MCP tools.

### Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Application Routes

- `/` — **Decks Workspace**: Local presentation library (`localStorage` persisted), blank deck creation, Three.js 3D file ingestion dropzone (`.md`, `.html`, `.json`, `.pdf`, slide images), and 3D deck preview.
- `/studio/[deckId]` — **Deck & Asset Studio**: 3-pane editor with slide reordering, inline editing (standard layouts, image slides, and custom HTML artifact slides), callout stats, speaker notes, topic keywords, CSV/URL asset registration (`overlay` iframe vs `popup` child browser window), and 2D/3D stage preview.
- `/present/[deckId]` — **Live Present Mode**: Full-viewport presentation stage. Arms session mic state exclusively on entry and disarms on exit. Includes slide grid (`G`), speaker notes (`N`), 3D spatial view, `Last cue` tally with Undo (`Z`), and live `window.__DECKLIN_MCP__` state inspection.

### VoiceOS / MCP Client Hook

While in Present Mode (or anywhere inside `PodiumProvider`), external WebSocket/VoiceOS bridges can invoke `window.__DECKLIN_MCP__`:
- `next_slide()` / `prev_slide()` / `go_to_slide(indexOrTopic)`
- `open_asset(keyOrAlias)` / `close_asset()` / `play_demo(keyOrAlias)`
- `undo()` / `get_state()` / `utterance(naturalSpeechText)`

## Try the voice side now

```bash
cd voice/stage-manager && bun standalone.ts     # then open http://127.0.0.1:4317
```

This runs keyboard-only, without VoiceOS: → ← slides, M metrics, D demo, P play/pause, Esc
close, Z undo. With VoiceOS installed, the same deck is driven by voice. See
[`voice/stage-manager/README.md`](../voice/stage-manager/README.md).

## Findings so far (details in `docs/research/`)

- **VoiceOS has no speech-to-text API.** It does the listening; integrations only ever get text.
- **Hands-free agent mode needs a wake word** (default "VoiceOS", configurable). Speech
  without one is ignored, so "VoiceOS, next slide" works and a bare "next slide" doesn't.
- **Dictation can't give a continuous transcript.** From the VoiceOS app's code, hands-free
  dictation is one recording (up to 20 min) delivered when you stop. The dictation hook fires
  once, on the final text. So **session notes need our own speech-to-text**
  (Web Speech API or Deepgram in the web app), or timeline-only notes for the MVP.
- **Installing a custom integration:** the docs' "Install from folder" screen isn't in the current app.
  The route that works: **Apps → Custom → Create** any placeholder app and Save it, then
  `bun voice/stage-manager/deploy.ts` copies our code in. VoiceOS keeps its own copy of the manifest:
  it only re-reads ours through the **Try again** button, which appears when the app is in an error
  state. The manifest `summary` must be at most 140 characters, or VoiceOS silently rejects it.
- **How commands flow (measured):** our transcript hook sees every agent-mode command first and handles
  common ones itself in about 1–15 ms. It returns no spoken text, so VoiceOS stays silent and shows
  nothing. Vaguer requests go to VoiceOS's agent, which calls our tools in about 3 s and may speak a
  reply (turn off "Enable Agent voice" in VoiceOS for a silent demo).
- **Wake word:** in hands-free mode, VoiceOS only acts if the wake word comes **first** (optionally
  after "hey" or "okay"), and the command is what follows it.

## Repo layout

```
docs/PROJECT_VISION.md     the vision
docs/ARCHITECTURE_PLAN.md  architecture, tools, prompting, safety, web app contract, spikes
docs/research/             what we learned about VoiceOS
voice/stage-manager/       VoiceOS integration + stage server + stand-in deck (Sparsh)
voice/probe/               logs everything VoiceOS sends, for testing (Sparsh)
examples/                  sample notes + metrics CSV for "Build with Decklin" (fictional data)
demo-video/                Remotion project for the 60-second demo video
```
