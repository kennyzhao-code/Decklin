# Voice Probe

A throwaway VoiceOS integration that records everything VoiceOS sends it, so we can
answer the voice-side unknowns in `docs/ARCHITECTURE_PLAN.md` (spikes S0, S2–S4, S6) by
talking to it. It has no dependencies, needs only `bun`, and writes only to a local log file.

- `next_slide`, `open_asset` (Metrics | Demo): fake tools that log their arguments.
- Transcript hook: logs every agent-mode turn. If the whole utterance (after the wake word)
  is "next slide", it handles the turn itself and the agent never runs.
- Dictation hook: logs dictation while Chrome, Safari, Arc or TextEdit is in front, then lets it paste
  normally.
- Turn-complete hook: logs what the agent said and which tools it used.

## Setup (once)

1. Finish VoiceOS onboarding and sign in.
2. Demo-machine safety first (plan §7): turn off `codingAgentDangerouslyBypassPermissions`
   and native actions you don't need, and disable other integrations while testing.
3. VoiceOS → Settings → Agent Mode → Integrations → **Install from folder** → pick this folder.
   The consent sheet should list "transcript access". After editing files, hit **Reload**.

Watch the log in a terminal while you test:

```bash
tail -f ~/Library/Logs/terminalx-voice-probe.jsonl | jq -c '{dt_ms, event, data}'
```

## What to say, and what it tells us

| # | Do | Look for in the log |
|---|---|---|
| 1 | Push-to-talk Agent: "next slide" | `voiceos_hook_transcript` payload: its exact fields, whether the wake word is in it. Then `handled_by_hook`. Did the agent stay silent? |
| 2 | Push-to-talk: "let's pull up the metrics" | `tool_call open_asset {"asset":"Metrics"}`, which means the agent routed natural speech. Note the time from speaking to the log line. |
| 3 | Push-to-talk: "I'll now go over our numbers" | Does the agent infer Metrics with no asset named? |
| 4 | Double-tap Agent shortcut (hands-free). Say "VoiceOS, next slide" ×10 | How many fire, latency, whether the session stays on for 15 min. |
| 5 | Settings → wake words: add `let's`. Say "let's move on to the next slide", then read a paragraph aloud | Which turns fire, false fires, whether the wake word must come first. |
| 6 | Hands-free **dictation** with TextEdit in front. Talk for 30 s with pauses | Does `voiceos_hook_dictation` fire per utterance, or once at stop? This decides whether we can listen continuously. |
| 7 | Any turn | `voiceos_hook_turn_complete`: is the agent's reply spoken? What does the receipt contain? |

Write down results in `docs/spike-results.md`. The log has real transcripts, so it stays
out of git and on this machine.
