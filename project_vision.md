# Project Vision: Voice-Controlled Pitch Assistant (working title)

> Hackathon project. This doc aligns the team on the vision. Specifics (stack, task split) are still TBD.

## One-liner
A personal AI stage manager for presenters. You talk, and it controls your presentation: advancing slides, pulling up spreadsheets, and playing demos. No clicker and no standing at the laptop.

## The problem
- Presenting while controlling a computer is awkward. Presenters get tied to the laptop or a clicker.
- In-person pitches (investors, founders, customers, class presentations) work best when the presenter walks, gestures, and talks to the room.
- Virtual presentations involve a lot of manual window switching: slides, then a spreadsheet, then a demo, then back to the slides.

## The vision
The presenter speaks naturally, and an AI agent acts like a second person running their screen.

Example flow:
1. "Hey everyone, I'll now go over our metrics." The agent opens the metrics spreadsheet on screen.
2. The presenter walks through the numbers.
3. "Okay, that's it here, let's go back to the presentation." The agent closes the spreadsheet and returns to the deck.
4. "Let's move on to the next slide." The agent advances the slide.
5. "Let's play the demo." The agent clicks and plays the demo on screen.

The agent should infer intent from natural speech, not only from rigid commands.

## Who it's for
- Founders pitching investors or customers
- Students presenting for courses or school
- Anyone giving a talk, in person or virtual

## Core features (draft)
1. **Presentation input:** Create a deck in the web app (slides or a React/HTML artifact) or upload an existing one.
2. **Present mode:** The presenter presses "Present" in the web app. Only then does the mic start listening, and it keeps listening until the session ends.
3. **Voice control:** Next/previous slide, jump to a slide or topic, and open and close assets (spreadsheets, demos, videos).
4. **Context awareness:** The agent knows the deck contents, the current slide, and the registered assets, so "pull up the metrics" resolves to the right thing.
5. **Hands-free operation:** Works while the presenter walks around the stage, with no clicker.

## Technology direction
- **VoiceOS** is the voice layer. We integrate it into the web app, likely through a custom MCP integration exposing presentation tools (e.g. next_slide, go_to_slide, open_asset, close_asset, play_demo, get_state).
- **Web app** renders the deck and assets and reports its state to the agent.
- **AI agent** interprets speech in context and calls the right tools.
- **Scope:** Control is web-app-only for the hackathon. No full desktop control.
- Exact architecture is TBD, including how the app and VoiceOS communicate (e.g. a WebSocket bridge).

## Decisions so far
- **Scope:** Web-app-only control.
- **Deck format:** Decide after the MVP. Pick whatever is easiest (a React/HTML deck is the likely start).
- **Mic behavior:** Always listening, but only after the presenter presses "Present". It stops when the session ends.
- **Assets:** Other browser tabs (e.g. a Google Sheet or demo page in Chrome).
- **Demo plan:** TBD.

## Open questions for the team
- How does the web app reach other Chrome tabs? A browser extension, or opening assets in an iframe or popup the app controls? Browsers restrict a page from controlling other tabs, so this affects "web-app-only".
- Does VoiceOS support continuous listening for a whole session, or does it need a hotkey? Confirm early.
- How are assets registered and named (e.g. "metrics" maps to a URL)?
- How do we handle misheard commands (undo, on-screen "heard X" indicator)?
- What will we show the judges in the demo?

## Possible stretch ideas
- Track the talk against speaker notes and time
- Pre-load the next asset based on the live transcript
- Q&A mode that jumps to the relevant slide
- Rehearsal mode with feedback

## Non-goals (for now)
- Generating full decks from scratch with AI
- Replacing the presenter or auto-narrating the talk
