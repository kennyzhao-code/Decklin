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
6. **Session notes (proposed):** After the presentation, the web app produces notes the presenter can share with their team, so people who weren't in the room get the context. See "Feature: session notes" below.

## Feature: session notes (proposed)

When the presenter ends the session, the app generates a short notes page from what happened during the talk.

What the notes contain:
- **Key points:** the main points covered, grouped by slide or section.
- **Action items:** follow-ups, with an owner when one was named (e.g. "Send the metrics sheet to the investor: Sarah").
- **Questions from the audience:** what was asked and how it was answered, plus anything left open.
- **Decisions:** anything agreed on during the session.
- **Session timeline:** which slides and assets were shown, in order, with timestamps. This comes straight from the stage server's session log.

Who it's for: the presenter's team members who weren't there. For example, a founder pitches an investor, and the cofounders read the notes afterward to know what was promised and what to prepare.

How it would work:
- The app sends the session transcript and the timeline to an LLM (e.g. Claude) with a prompt for the sections above.
- The presenter reviews and edits the notes before sharing. They can copy them, export them as Markdown, or send a link.

Constraint to resolve: VoiceOS only passes us the spoken turns that start with a wake word, not the whole talk. Key points and audience questions need a full transcript. Options:
- The VoiceOS dictation hook, if spike S6 shows it delivers text continuously.
- Our own speech-to-text in the web app (e.g. the browser's Web Speech API or Deepgram), running only for notes.
- Timeline-only notes for the MVP (slides and assets shown, plus any commands heard), with full notes as a stretch goal.

Privacy: the notes need a recording of what everyone in the room said. The presenter should turn notes on explicitly, and the app should show that notes are being recorded.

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
- Session notes: is it MVP or stretch? Where does the full transcript come from (see "Feature: session notes")?

## Possible stretch ideas
- Track the talk against speaker notes and time
- Pre-load the next asset based on the live transcript
- Q&A mode that jumps to the relevant slide
- Rehearsal mode with feedback

## Non-goals (for now)
- Generating full decks from scratch with AI
- Replacing the presenter or auto-narrating the talk
