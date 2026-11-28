# Podium — Stage Workspace Web App

Next.js web application for authoring/importing presentations, binding external browser assets (spreadsheets, demos, URLs, videos), and running hands-free live sessions via VoiceOS / MCP tools.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Application Routes

- `/` — **Decks Workspace**: Local presentation library (`localStorage` persisted), blank deck creation, Three.js 3D file ingestion dropzone (`.md`, `.html`, `.json`, `.pdf`, slide images), and 3D deck preview.
- `/studio/[deckId]` — **Deck & Asset Studio**: 3-pane editor with slide reordering, inline editing (standard layouts, image slides, and custom HTML artifact slides), callout stats, speaker notes, topic keywords, CSV/URL asset registration (`overlay` iframe vs `popup` child browser window), and 2D/3D stage preview.
- `/present/[deckId]` — **Live Present Mode**: Full-viewport presentation stage. Arms session mic state exclusively on entry and disarms on exit. Includes slide grid (`G`), speaker notes (`N`), 3D spatial view, `HEARD → ACTION` tally with Undo (`Z`), and live `window.__PODIUM_MCP__` state inspection.

## VoiceOS / MCP Client Hook

While in Present Mode (or anywhere inside `PodiumProvider`), external WebSocket/VoiceOS bridges can invoke `window.__PODIUM_MCP__`:
- `next_slide()` / `prev_slide()` / `go_to_slide(indexOrTopic)`
- `open_asset(keyOrAlias)` / `close_asset()` / `play_demo(keyOrAlias)`
- `undo()` / `get_state()` / `utterance(naturalSpeechText)`
