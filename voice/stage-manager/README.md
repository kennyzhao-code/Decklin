# Stage Manager (voice side, v0)

A sample deck you can drive with your voice through VoiceOS. One folder, no dependencies:

| File | What it is |
|---|---|
| `voiceos.integration.json` | The manifest VoiceOS installs: 8 tools + the transcript hook |
| `server.ts` | The MCP server VoiceOS runs: tools, the hook, the agent instructions |
| `stage.ts` | What's on screen (one `dispatch()` for voice, hook and keyboard) + the page server |
| `deck.json` | The sample deck: slide titles/keywords and the assets (Metrics, Demo) |
| `deck.html` | The sample deck page (placeholder until the real frontend lands) |
| `deploy.ts` | Bundles everything into one `server.ts` and copies it into the VoiceOS app folder (see Run it) |
| `standalone.ts` | Runs the deck without VoiceOS, keyboard only |

## Run it

1. Install it into VoiceOS. The docs' "Settings → Agent Mode → Integrations → Install from
   folder" isn't in the current app. Instead, use **Apps → Custom → Create**: build any small
   placeholder app and **Save** it. Then run `bun deploy.ts` from this folder: it copies our code
   into the app folder VoiceOS made (under `~/Library/Application Support/VoiceOS/custom-mcps/`),
   bundling everything into one `server.ts` (VoiceOS keeps only a fixed set of file names when it copies an app) and keeping that app's id, runtime and icon. Then toggle the app off and on, or restart VoiceOS (the current app has no Reload button). Repeat `bun deploy.ts`
   + toggle after every edit here. Don't use **Edit with AI** on it, because that regenerates the folder.
   (Install this one, not `voice/probe` as well: two transcript hooks would both run.)
2. Open **http://127.0.0.1:4317** in Chrome and make it fullscreen. The deck only shows while
   VoiceOS is running the integration.
3. Talk to the VoiceOS agent (push-to-talk, or double-tap for hands-free + "VoiceOS, …").

After editing any file: `bun deploy.ts`, toggle the app off and on in VoiceOS, then refresh the page.

Without VoiceOS (keyboard only, e.g. for frontend work): `bun standalone.ts`. Don't run it while
the VoiceOS integration is on, since both want port 4317.

## Web app bridge (Podium)

Podium's Present mode mounts `src/components/stage/voice-bridge.tsx`, which connects to
`ws://127.0.0.1:4317/ws` (allowed origins: this server's own page, `localhost:3000`, plus any in
`STAGE_ORIGINS`). Messages:

| From | Message | Meaning |
|---|---|---|
| page | `hello {deck: {slides: [{title, keywords}], assets: [{id, name, kind, aliases}]}}` | Use this deck for voice (replaces `deck.json`). Text is capped and flattened, because it reaches the agent. |
| page | `sync {state: {slide, asset, media}}` | The page moved on its own (keys, clicks): adopt it. |
| server | `state {state, cmd, source, heard}` | A voice command changed the state: apply it. `slide` is 0-based; `asset` is the page's asset id. |

Run both: VoiceOS runs this server; `npm run dev` at the repo root, then open a deck in Present mode.

## Things to say

| Say | Path | What happens |
|---|---|---|
| "next slide", "let's move on to the next slide" | hook | instant, no AI involved |
| "go back", "go to slide 5", "back to the presentation", "play the demo", "pause", "undo that" | hook | instant |
| "let's pull up the metrics", "jump to pricing", "I'll now go over our numbers" | agent | VoiceOS agent picks a tool, using the slide list our hook adds |
| anything while the demo plays | hook | blocked, except pause / close / undo |

Keys on the page: → ← (and clicker PageUp/PageDown), 1–8, M metrics, D demo, P play/pause,
Esc close, Z undo. A pill bottom-right shows what was heard and what it did.

## Log

Every hook call (with the real transcript and how long we took), tool call and screen change:

```bash
tail -f ~/Library/Logs/terminalx-stage-manager.jsonl | jq -c '{event, data}'
```

It holds real transcripts, so it stays on this Mac (`*.jsonl` is git-ignored).

## Safety

- Tools accept only the slide numbers/titles and asset names in `deck.json`. No URLs, paths or shell.
- Only our own page (origin `127.0.0.1:4317`) can connect to the deck socket, and the server binds to localhost.
  (A local program can fake the origin; the most it could do is change slides.)
- Nothing leaves the machine except what VoiceOS's agent already sees. The agent gets slide titles and asset
  names (our own `deck.json`), never slide bodies or page content. If decks are ever imported, cap and strip
  titles first, since they would become a prompt-injection channel.
- When the deck page is closed, the hook does nothing, nothing is logged, and VoiceOS behaves as normal.
  **Close the deck tab when the talk ends**: while it's open, short words like "pause" or "next" belong to the deck.
