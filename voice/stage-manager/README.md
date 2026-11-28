# Stage Manager (voice side, v0)

A sample deck you can drive with your voice through VoiceOS. One folder, no dependencies:

| File | What it is |
|---|---|
| `voiceos.integration.json` | The manifest VoiceOS installs: 8 tools + the transcript hook |
| `server.ts` | The MCP server VoiceOS runs: tools, the hook, the agent instructions |
| `stage.ts` | What's on screen (one `dispatch()` for voice, hook and keyboard) + the page server |
| `deck.json` | The stand-in deck, used until the web app sends its own deck (`hello`) |
| `deck.html` | A stand-in deck page at http://127.0.0.1:4317 (the Decklin web app is the real one) |
| `deploy.ts` | Bundles everything into one `server.ts` and copies it into the VoiceOS app folder (see Run it) |
| `standalone.ts` | Runs the deck server without VoiceOS (keyboard and the "Decklin" wake word work) |

## Run it

1. Install it into VoiceOS. The docs' "Settings → Agent Mode → Integrations → Install from
   folder" isn't in the current app. Instead, use **Apps → Custom → Create**: build any small
   placeholder app and **Save** it. Then run `bun deploy.ts` from this folder: it copies our code
   into the app folder VoiceOS made (under `~/Library/Application Support/VoiceOS/custom-mcps/`),
   bundling everything into one `server.ts` (VoiceOS keeps only a fixed set of file names when it copies an app) and keeping that app's id, runtime and icon. Then toggle the app off and on, or restart VoiceOS (the current app has no Reload button). Repeat `bun deploy.ts`
   + toggle after every edit here. Don't use **Edit with AI** on it, because that regenerates the folder.
   (Install this one, not `voice/probe` as well: two transcript hooks would both run.)
2. Run the Decklin web app (`npm run dev` at the repo root), open a deck in Chrome and click
   **Present**. (http://127.0.0.1:4317 still serves a bare stand-in deck, handy for testing the
   voice server alone.)
3. Talk, either way:
   - **Wake word, no keys:** in Decklin's Present mode, just say "Decklin, next slide",
     "Decklin, pull up the metrics". Chrome listens (allow the mic once); only a command that
     starts right after "Decklin" counts, so the product name in normal talk doesn't trigger it. L toggles it. VoiceOS 0.1.43 has wake-word code but never starts it, so
     this lane is ours.
   - **Push-to-talk:** hold ⌥⌃ and say "next slide". Vague requests go to the VoiceOS agent.

After editing any file: `bun deploy.ts`, toggle the app off and on in VoiceOS, then refresh the page.

Without VoiceOS (keyboard and "Decklin", e.g. for frontend work): `bun standalone.ts`. Don't run it while
the VoiceOS integration is on, since both want port 4317.

## Web app bridge (Decklin)

Decklin's Present mode mounts `src/components/stage/voice-bridge.tsx`, which connects to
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
| "let's pull up the metrics", "jump to pricing", "I'll now go over our numbers" | hook | instant: slide titles and asset names are matched locally |
| "show them the numbers thing", "what's on the next slide?" | agent | VoiceOS agent picks a tool, using the slide list our hook adds |
| anything while the demo plays | hook | blocked, except pause / close / undo |

Keys in Present are listed in the root README. (The stand-in page at :4317 also takes 1–8,
M metrics, D demo, P play/pause.)

## Log

Every hook call (with the real transcript and how long we took), tool call and screen change:

```bash
tail -f ~/Library/Logs/terminalx-stage-manager.jsonl | jq -c '{event, data}'
```

It holds real transcripts, so it stays on this Mac (`*.jsonl` is git-ignored).

## Editing slides by voice

"Decklin, change the headline to Retention up 40%", "Decklin, add a bullet: launched in three
cities", "Decklin, make the title bold", "Decklin, make that number red", "Decklin, center the
headline", "Decklin, increase the font size", "Decklin, undo", "Decklin, redo". Works in Present (the Live
edits sidebar shows each edit, with undo/redo and a typed box).

- One engine for spoken and typed edits: Andy's live edit (`src/lib/live-edit/`, `/api/edit-slide`).
  Needs `TERMINALX26_API_KEY` in `.env` at the repo root; restart `npm run dev` after adding it. The
  key stays on the Next.js server.
- The voice server decides what is an edit: it must start with an edit verb **and** say what it
  edits (headline, title, bullet, stat, text, font, colour, background, box, …, or "it/that/this"),
  so pitch sentences like "Decklin, make no mistake…" don't trigger edits. Not while a demo plays or
  another app is in front; one edit even if Chrome and push-to-talk both hear it.
- Formatting (bold, colour, size, alignment) needs a freeform slide: the first style request on a
  template slide turns it into one (undo turns it back).
- "Undo" reverts the last voice edit while you're still on that slide; after you move on it undoes
  navigation. "Redo" re-applies the last undone edit on the slide on screen.
- Keep one Decklin tab open: Chrome allows one speech-recognition session at a time.

## Switching to other apps

"Decklin, open the Excel sheet" brings Microsoft Excel (already open with your workbook) to the front;
"Decklin, back to the slides" (or "open Chrome", "back to the browser", "close Excel") returns to the
window you were presenting from. The deck flashes "Excel…" at once so you know it heard you. Also Word and
PowerPoint. While you're in Excel, any slide command ("Decklin, next slide") returns to the deck first.

- Allowlist only (`APPS` in `server.ts`). The server only *focuses* an app (`open -b <bundle id>`) and
  records which app was in front with `lsappinfo`: no keystrokes, no file paths, no AppleScript, so no
  macOS permission prompt and nothing a spoken or injected phrase can abuse.
- Open the workbook before the talk; this brings Excel's front window forward, not a specific file.
- While Excel is in front, "back to the slides" / "go back to Chrome" work even without "Decklin"
  (only the way back; the worst a stray phrase can do is bring the deck forward).
- It never launches an app: if Excel isn't open you'll see "Excel isn't open" instead of its start screen.
- For the talk: one Chrome window (Present), the Excel window on the same display as the deck, one
  workbook open. If "back to the slides" isn't heard while Excel is in front, use push-to-talk
  (hold ⌥⌃), which works from any app; Cmd-Tab also works and is detected.
- `STAGE_DRY_APPS=1` logs the switch instead of doing it (for tests).

## Safety

- Voice can only change what's on our deck: tools and the hook accept slide numbers/titles and asset
  names from the active deck (Decklin's, via `hello`, or `deck.json`). No URLs, paths or shell.
- The deck socket accepts our own page, Decklin on `localhost:3000`, and `STAGE_ORIGINS`; it binds to
  localhost. Anything served on port 3000 while VoiceOS runs can move slides. A local program can
  fake the origin; the most it can do is the same.
- Deck text reaching the agent is capped and flattened (titles 80 chars, 3 aliases per asset in the
  agent's context). Only present decks you trust: an imported deck's titles become agent input.
- Audio: VoiceOS streams the mic to its own speech provider. Wake-word listening (on in Decklin's
  Present mode, L toggles it) uses Chrome's recognition, which sends audio to Google.
- When the deck page is closed, the hook does nothing, nothing is logged, and VoiceOS behaves as normal.
  **Close the deck tab when the talk ends**: while it's open, short words like "pause" or "next" belong to the deck.
- For the pitch: use overlay assets (Chrome blocks popups opened by voice), and run Decklin as a
  production build (`npm run build && npm start`) so no dev overlay can cover the slides.
