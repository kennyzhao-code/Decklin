# Stage Manager (voice side, v0)

A sample deck you can drive with your voice through VoiceOS. One folder, no dependencies:

| File | What it is |
|---|---|
| `voiceos.integration.json` | The manifest VoiceOS installs: 8 tools + the transcript hook |
| `server.ts` | The MCP server VoiceOS runs: tools, the hook, the agent instructions |
| `stage.ts` | What's on screen (one `dispatch()` for voice, hook and keyboard) + the page server |
| `deck.json` | The sample deck: slide titles/keywords and the assets (Metrics, Demo) |
| `deck.html` | The sample deck page (placeholder until the real frontend lands) |

## Run it

1. Install it into VoiceOS. The docs' "Settings → Agent Mode → Integrations → Install from
   folder" isn't in the current app. Instead, use **Apps → Custom → Create**: build any small
   placeholder app and **Save** it. Then copy these files into the folder VoiceOS made, keeping
   its manifest `id`, and press **Reload** on the app. (Install this one, not `voice/probe` as
   well: two transcript hooks would both run.)
2. Open **http://127.0.0.1:4317** in Chrome and make it fullscreen. The deck only shows while
   VoiceOS is running the integration.
3. Talk to the VoiceOS agent (push-to-talk, or double-tap for hands-free + "VoiceOS, …").

After editing any file: the integration's **Reload** button in VoiceOS, then refresh the page.

Without VoiceOS (keyboard only, e.g. for frontend work): `bun stage.ts`. Don't run it while
the VoiceOS integration is on, since both want port 4317.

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
- Only our own page (origin `127.0.0.1:4317`) can connect to the deck socket. The server binds to localhost.
- Nothing leaves the machine; no slide text or page content is sent back to the model.
- When the deck page is closed, the hook does nothing and VoiceOS behaves as normal.
