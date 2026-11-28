/**
 * Pull a slide-edit request out of a speech transcript ("…okay, Decklin, make the title red").
 * Navigation ("Decklin, next slide") is left to the voice server; this only claims edits.
 *
 * "Decklin" is also the product name, so the edit must start right after the wake word with an
 * edit verb: "With Decklin you can change slides by voice" is not an edit.
 */
const WAKE = /\b(?:decklin|decklyn|declan|deck lin|decklan|deckland)\b(?!['’]s\b)/i;
const LEAD_IN =
  /^(?:(?:okay|ok|so|um|uh|hey|please|now|alright|can you|could you|would you|will you|let's|lets|i want you to|i'd like you to|go ahead and)\s*,?\s*)+/i;
const NAVIGATION =
  /^(next|previous|prev|back|go\b|first slide|last slide|jump|skip|open|pull up|bring up|close|play|pause|stop|resume|return|move on|move to (the )?(next|previous|first|last|slide)|show (me )?(the )?(metrics|demo|sheet|spreadsheet|numbers))/i;
const EDIT_START =
  /^(make|change|set|add|remove|delete|drop|rename|replace|rewrite|reword|shorten|bold|unbold|italicize|italicise|underline|increase|decrease|enlarge|shrink|move|put|insert|align|center|centre|highlight|swap|update|write|fix|turn|colou?r|use|give|resize|edit|retitle|capitalize|split|merge|clear|erase|bump|tighten)\b/i;
const UNDO_EDIT = /^(undo|revert|reverse)\b.*\b(edit|change)\b/i;
const REDO_EDIT = /^(redo|re-do|reapply|re-apply|bring back)\b.*\b(edit|change)\b|^redo( that| it)?$/i;

export type HeardIntent =
  | { kind: "edit"; command: string }
  | { kind: "undo-edit"; command: string }
  | { kind: "redo-edit"; command: string }
  | { kind: "armed" }
  | null;

/** `armed`: a bare "Decklin" came in the previous phrase, so this phrase is addressed to us. */
export function parseHeard(heard: string, armed: boolean): HeardIntent {
  const parts = heard.split(WAKE);
  let command: string;
  if (parts.length >= 2) {
    command = parts[parts.length - 1];
    if (!command.replace(/[\s,.:!?-]/g, "")) return { kind: "armed" };
  } else if (armed) {
    command = heard;
  } else {
    return null;
  }
  command = command.replace(/^[\s,.:!?-]+/, "").replace(LEAD_IN, "").trim();
  if (!command) return { kind: "armed" };
  if (UNDO_EDIT.test(command)) return { kind: "undo-edit", command };
  if (REDO_EDIT.test(command.replace(/[.!]+$/, ""))) return { kind: "redo-edit", command };
  if (NAVIGATION.test(command) || !EDIT_START.test(command)) return null;
  return { kind: "edit", command: command.replace(/[.!]+$/, "") };
}

/** For the typed box: does this read like navigation rather than an edit? */
export const looksLikeNavigation = (text: string) => NAVIGATION.test(text.trim().replace(LEAD_IN, ""));
