/**
 * Was this sentence spoken to Decklin, or to the room?
 *
 * The rules are the voice server's (`voice/stage-manager/server.ts`), which tuned
 * them against live mishears: the wake word and the spellings Chrome produces for
 * it, the guard that a command must start right after the wake word, and the edit
 * shapes. They live here so the page can ask the same question without a round
 * trip, and so the server can import one copy instead of two drifting ones.
 *
 * The distinction matters because the room recorder hears everything. "Decklin,
 * make the background yellow" is an instruction to the app and has no place in
 * meeting notes; "with Decklin you never touch the keyboard" is the pitch itself.
 */

/** Wake word plus the spellings speech recognition actually produces for it. */
export const WAKE = /\b(?:decklin|decklyn|declan|decklan|deckland|deck lin|deck land|deckling|deck lynn)\b(?!['’]s\b)/i;

/**
 * What speech recognition writes instead of "Decklin" when it has never heard
 * the name: observed live as "They can close that" and "Definitely, can you
 * underline the title". These are ordinary English, so on their own they prove
 * nothing — they only count under the strict test in `classifyUtterance`.
 */
const WAKE_MISHEARD = /^(?:and\s+)?(?:yeah[\s,.]+)?(?:they can|the can|that can|deck|dec|definitely|defiantly|heckling|technically)\b/i;

/** Terms worth boosting in the recognizer so the wake word survives transcription. */
export const WAKE_KEYTERMS = ["Decklin", "Decklin next slide", "Hey Decklin"];

const LEAD_IN =
  /^(?:(?:okay|ok|so|um|uh|hey|please|now|alright|all right|can you|could you|would you|will you|let's|lets|i want you to|i'd like you to|go ahead and)\s*,?\s*)+/i;

/** First word after the lead-ins for a navigation or asset command. */
const STARTS_LIKE_COMMAND =
  /^(bold|italici[sz]e|italic|underline|highlight|next|previous|back|open|show|pull|bring|close|play|pause|stop|resume|start|jump|skip|go|move|undo|redo|switch|return|look|slide)\b/i;

const EDIT_NOUN =
  "headline|heading|title|subtitle|bullets?|points?|stats?|number|figure|slide|text|line|first|second|third|last|background|font|colou?r|box|shape|notes|image|logo|typos?|spelling|grammar|word|sentence";

/** "change the headline to …", "make it yellow" — an edit names what it edits. */
const EDIT_RE = new RegExp(
  "^(?:(?:chang(?:e|ed|es)|ma(?:ke|kes|de)|renam(?:e|ed|es)|replac(?:e|ed|es)|add(?:ed|s)?|remov(?:e|ed|es)|delet(?:e|ed|es)|updat(?:e|ed|es)|sets?|rewrit(?:e|es|ten)|edit(?:ed|s)?|puts?|insert(?:ed|s)?|swap(?:ped|s)?|drop(?:ped|s)?|fix(?:ed|es)?|shorten(?:ed|s)?|retitled?|reword(?:ed|s)?" +
    "|bold(?:ed)?|unbold|italici[sz]ed?|underlined?|highlight(?:ed)?|cent(?:er|re)d?|align(?:ed)?|colou?r(?:ed)?|increased?|decreased?|enlarged?|shrink|resized?|capitali[sz]ed?)\\b(?= (?:it|that|this)\\b|.*\\b(?:" +
    EDIT_NOUN +
    ")\\b)" +
    "|(?:moved?|turn(?:ed)?|give|clear(?:ed)?|erased?) (?:the |this |that |my |our )?(?:headline|heading|title|subtitle|bullets?|points?|stats?|text|background|font|box|shape|notes|image|logo)\\b)",
  "i",
);

export type AddressedKind = "command" | "edit" | "wake-only";

export interface Addressed {
  /** True when the sentence was spoken to the app rather than to the room. */
  addressed: boolean;
  kind: AddressedKind | null;
}

/**
 * Decide from the text alone. Deliberately conservative in one direction: a
 * sentence that merely mentions the product ("with Decklin you never touch the
 * keyboard") stays in the transcript, because the words after the wake word are
 * not a command.
 */
/** "Back to the slides" works without the wake word while another app is in front (server rule). */
const RETURN_ONLY = /^(?:(?:all right|alright|ok|okay|now|so)[\s,]+)?(?:let'?s )?(?:(?:go|come|head|switch) )?back(?: to (?:the )?(?:slides?|presentation|deck|slide deck|chrome|browser))?[\s.!]*$/i;

export function classifyUtterance(text: string): Addressed {
  const match = WAKE.exec(text);
  if (!match) return RETURN_ONLY.test(text.trim()) ? { addressed: true, kind: "command" } : { addressed: false, kind: null };

  // Only what follows the wake word can be the instruction.
  const after = text
    .slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?-]+/, "")
    .replace(LEAD_IN, "")
    .trim();

  if (!after) return { addressed: true, kind: "wake-only" };
  if (EDIT_RE.test(after)) return { addressed: true, kind: "edit" };
  if (STARTS_LIKE_COMMAND.test(after)) return { addressed: true, kind: "command" };

  // Named but not instructed: the product came up in the talk.
  return { addressed: false, kind: null };
}

const squash = (s: string) =>
  s.toLowerCase().replace(WAKE, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * Second signal, stronger than the text rules: the app actually acted on this
 * sentence. Catches a command whose wake word was mangled beyond the regex, by
 * comparing against what the voice lane executed.
 */
export function matchesExecuted(text: string, executed: string[]): boolean {
  const said = squash(text);
  if (said.length < 4) return false;
  return executed.some((e) => {
    const ran = squash(e);
    if (ran.length < 4) return false;
    // Containment counts only when the two are about the same length: Chrome often finalises a long
    // stretch of talk together with the command ("…say it out loud, Decklin, fix the typo"), and
    // that line is mostly talk to the room, not an instruction.
    const close = Math.min(said.length, ran.length) / Math.max(said.length, ran.length) >= 0.6;
    return said === ran || (close && (said.includes(ran) || ran.includes(said)));
  });
}

/**
 * The part of a line said to the room before the wake word ("…say it out loud" in "…say it out
 * loud, Decklin, fix the typo"), or "" when there's too little to be talk.
 */
export function talkBeforeWake(text: string): string {
  const match = WAKE.exec(text);
  if (!match) return "";
  const before = text.slice(0, match.index).replace(/[\s,.:;!?-]+$/, "").trim();
  return before.split(/\s+/).filter(Boolean).length >= 3 ? before : "";
}
