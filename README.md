<div align="center">

<img src="public/decklin-logo.png" alt="Decklin" width="96" />

# Decklin

### Your pitching companion. Just talk.

**Present, pull up your numbers, and fix your slides by voice. Then walk away with the notes and the follow-up email already written.**

![Built on VoiceOS](https://img.shields.io/badge/built%20on-VoiceOS-0047FF?style=flat-square)
![Claude](https://img.shields.io/badge/AI-Claude-111827?style=flat-square)
![Next.js 14](https://img.shields.io/badge/Next.js-14-111827?style=flat-square)
![TerminalX 2026](https://img.shields.io/badge/TerminalX-2026-0047FF?style=flat-square)
[![Watch Demo](https://img.shields.io/badge/demo-YouTube-FF0000?style=flat-square&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=zuLmywOlnpk)

</div>

---

## The problem

Every presenter is stuck in one of two places: **behind the laptop**, fumbling with keys instead of facing the room, or **holding a clicker** that only goes forward and back.

Then an investor asks to see the metrics. Or you notice a typo while rehearsing out loud. A clicker can't help with either.

## What Decklin does

|                                | You say                                                                            | Decklin does                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🎤 **Present by voice**        | _"Decklin, next slide." · "Decklin, go to pricing."_                               | Moves the deck. No clicker, no keyboard.                                                                                                                                      |
| 📊 **Pull things up**          | _"Decklin, pull up the metrics." · "Decklin, open Excel." · "Back to the slides."_ | Opens the sheet or demo linked to that slide, switches to Excel, Word or PowerPoint, and comes back.                                                                          |
| ✏️ **Edit while you rehearse** | _"Decklin, change the headline to…" · "Decklin, make the title smaller."_          | Edits the slide on screen in 1–4 s. Every edit is logged in a sidebar with its own **undo / redo**.                                                                           |
| ✨ **Build the deck**          | Drop in your notes and a metrics CSV                                               | Claude drafts the whole deck, with your numbers linked to the right slide. Or import your own slides.                                                                         |
| 📝 **After the pitch**         | _(nothing: it was listening)_                                                      | A transcript stamped by slide, notes, unanswered questions, objections, next steps, a **follow-up email draft**, and suggested slide fixes from what the room pushed back on. |

## Why it's different

- **It knows your deck, not just "next".** Decklin knows your slide titles, linked assets and what's on screen, so _"pull up the numbers"_ opens the right sheet and _"go to the team slide"_ finds it.
- **Common commands skip the AI.** A VoiceOS transcript hook catches common commands like "next slide" and runs them in about 1–15 ms. Only vague requests go to an agent.
- **It knows when you're talking to it.** "Decklin" is also the product's name. _"With Decklin you never touch the keyboard"_ is part of the pitch, while _"Decklin, next slide"_ is a command. Only words right after the wake word count, and while a demo video plays, voice commands (except pause, close and undo) are ignored.
- **Edits you can trust on stage.** The AI returns structured edit operations, and the app checks each one before applying it. Each edit has its own undo and redo, which jump back to the slide it changed. A soft blue glow around the screen shows when Decklin is listening.
- **Rehearsal and presentation in one mode.** You practice in the same view you present from, and fix slides by voice without opening an editor.
- **It closes the loop.** The pitch doesn't end at the last slide: the follow-up email and the deck fixes are drafted from what was actually said in the room.

## How it works

```mermaid
flowchart LR
    V(["🎤 Presenter"]) -->|"Decklin, …"| W["Wake-word lane<br/>Chrome / Deepgram"]
    V -->|push-to-talk| VO["VoiceOS agent"]
    VO -->|"8 MCP tools +<br/>transcript hook"| S["Stage server<br/>(Bun, localhost)"]
    W --> S
    S -->|"navigate · open asset ·<br/>switch app"| P["Decklin web app<br/>Present mode"]
    S -->|edit request| E["/api/edit-slide<br/>Claude Haiku 5.5"]
    E -->|validated ops| P
    P -->|room transcript| N["/api/notes<br/>notes · follow-up email"]
    N --> F["/api/deck-fixes<br/>slide fixes to approve"]
```

- **VoiceOS integration** (`voice/stage-manager`): an MCP server with 8 tools (`next_slide`, `go_to_slide`, `open_asset`, `play_demo`, `undo_last`, …). Its transcript hook handles common commands before VoiceOS's agent runs. Install it with `bun deploy.ts`.
- **Hands-free wake word:** VoiceOS 0.1.43 includes wake-word code but never starts it, so we built our own listener. Chrome (or Deepgram, boosted to recognize "Decklin") listens and only acts on speech addressed to Decklin, including the misspellings speech recognition produces ("Deckling", "Deckland", "Declan").
- **One stage server** holds what's on screen. Voice, VoiceOS, keyboard and clicker all go through the same `dispatch()`, so they never disagree.
- **AI where it earns its place:** Claude Haiku 5.5 for live edits (speed), Claude Opus 5.5 for drafting decks and slide fixes (quality). API keys are used only on the server.

## Run it locally

```bash
npm install
cp .env.example .env          # add TERMINALX26_API_KEY (Claude); DEEPGRAM_API_KEY is optional
npm run dev                   # → http://127.0.0.1:3000

# voice server, in a second terminal (needs Bun: https://bun.sh)
cd voice/stage-manager && bun standalone.ts
```

Open a deck in **Chrome**, click **Present**, allow the microphone, and say _"Decklin, next slide."_ The **Decklin: 60-second pitch** deck is a ready-made demo. Keep **one** Present tab open: Chrome lets only one tab use speech recognition at a time. To try deck drafting, use the sample files in [`examples/`](examples/). For VoiceOS push-to-talk, see [`voice/stage-manager/README.md`](voice/stage-manager/README.md).

| Key               | In Present                          |
| ----------------- | ----------------------------------- |
| `←` `→` / clicker | Previous / next slide               |
| `E`               | Show or hide the Live edits sidebar |
| `Z` / `Shift+Z`   | Undo / redo Decklin's last edit     |
| `T`               | Live transcript                     |
| `L`               | Turn wake-word listening on or off  |
| `F`               | Fullscreen                          |

## Built with

**VoiceOS** (custom MCP integration) · **Claude** via the Anthropic SDK (Haiku 5.5, Opus 5.5, structured outputs) · **Next.js 14** + React + Tailwind · **Bun** stage server over WebSockets · **Deepgram** / Web Speech API for transcription · **Remotion** for the demo video.

## Repo map

```
src/app/             web app: home, studio (editor), present, notes, API routes
src/lib/live-edit/   voice edits: schema, validation, undo/redo
src/lib/deck-builder/ AI deck drafting from notes + metrics
src/lib/session/     room transcription and session records
src/lib/voice/       what counts as "spoken to Decklin" (shared with the voice server's rules)
voice/stage-manager/ VoiceOS integration + stage server
voice/probe/         logs everything VoiceOS sends (used to reverse-engineer the hook API)
examples/            sample notes + metrics CSV to try "Build with Decklin"
demo-video/          Remotion project for the 60-second demo
docs/                vision, original architecture plan, VoiceOS research, team notes
```

## Team

Built in one day at **TerminalX 2026** by **Andy Jung**, **Kenny Zhao**, **Mahek Patel**, **Parth Sanan** and **Sparsh Kochhar**.

<div align="center">

**Decklin.** _Just talk._

</div>
