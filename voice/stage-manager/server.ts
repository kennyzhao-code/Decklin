// Stage Manager: VoiceOS integration (MCP over stdio, no dependencies).
// VoiceOS spawns this; it also starts the deck page at http://127.0.0.1:4317.
// stdout is the protocol channel: never print anything else to it.
import { type Cmd, deck, dispatch, log, norm, notifyPage, pageConnected, setOnEdited, setOnHeard, setOnVisibility, startStage, state, summary } from "./stage";

const manifest = await Bun.file(`${import.meta.dir}/voiceos.integration.json`).json();

// Global rules for the VoiceOS agent (MCP server instructions).
const INSTRUCTIONS = `These rules apply only to turns that include a "[Stage Manager: live presentation in progress]" note; otherwise ignore Stage Manager. In those turns the speaker is presenting to a room, not chatting with you. When a request maps to a presentation action, call the tool at once. Never ask a follow-up question and never ask for confirmation. If you cannot tell what is meant, call get_state once; if it is still unclear, do nothing. After a Stage Manager tool succeeds, reply with nothing at all: the change on screen is the answer. Ignore speech addressed to the audience that is not about what is on screen.`;

// ---- Transcript hook: fixed commands are handled here, with no model in the loop. ----
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
// Wake words (VoiceOS strips its own in hands-free mode, but push-to-talk and Chrome keep them).
const LEAD = /^(hey |ok |okay )?(decklin|decklyn|declan|decklan|deckland|deck land|deckling|deck lynn|deck lin|voice ?os|voices|stage manager)\b,? ?|^(okay|ok|alright|all right|so|and|now|let's|lets|let us|please|can we|can you|could you|go ahead and) /;

// Mishearings seen in real sessions (fill from the log, not guesses).
const MISHEARS: Array<[RegExp, string]> = [
  [/\b(pullup|poll up|pole up|pull-up)\b/g, "pull up"],
  // Chrome often hears "slide" as "line" (live test, 2026-11-28).
  [/\b(next|previous|last|the) (line|lines|light|side|slice)\b/g, "$1 slide"],
  // Deepgram (numerals/smart_format) writes digits where Chrome writes words.
  [/\b1st\b/g, "first"],
  // Chrome writes "Excel" as "XL" (live test: "Decklin, open XL").
  [/\bxl\b/g, "excel"],
  [/\b(next|back|go back) 1\b/g, "$1 one"],
];

export function clean(t: string) {
  let s = norm(t);
  for (const [re, fix] of MISHEARS) s = s.replace(re, fix);
  for (let prev = ""; prev !== s; ) { prev = s; s = s.replace(LEAD, "").trim(); }
  return s.replace(/( (please|now|thanks|thank you))+$/, "").trim();
}

// Whole-utterance patterns only, so "we won't go to the next slide yet" never fires.
const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => Cmd]> = [
  [/^((go |come |head )?back to (the )?(presentation|slides?|slide deck|deck|slideshow)|close (it|that|this|the (sheet|demo|video|metrics|spreadsheet))|that's (it|all)( here| for (this|that|the \w+))?)$/, () => ({ type: "CLOSE" })],
  [/^((go to |move on to |moving on to |on to )?(the )?next( slide| one)?|move on|moving on|keep going|continue)$/, () => ({ type: "NEXT" })],
  // A bare "go back" while the sheet or demo is up means back to the slides.
  [/^go back$/, () => (state.asset ? { type: "CLOSE" } : { type: "PREV" })],
  [/^((go to )?(the )?previous( slide)?|go back (a slide|one( slide)?)|back one( slide)?)$/, () => ({ type: "PREV" })],
  // "go back to slide 2" too: it used to stop at "go back to slide" (= back to the slides).
  [/^(go |jump |skip |head |come )?(back |ahead |forward )?(to )?slide (number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/, (m) => ({ type: "GOTO", slide: NUM[m[5]] ?? Number(m[5]) })],
  // Live test: "go back to the first slide" was read as "go back" (previous slide).
  [/^((go|jump|skip|head) )?(back )?(to )?(the )?((first|opening) slide|beginning|start)$/, () => ({ type: "GOTO", slide: 1 })],
  [/^((go|jump|skip|head) )?(to )?(the )?(last|final) slide$/, () => ({ type: "GOTO", slide: deck.slides.length })],
  [/^((play|start|roll|run)( the)? (demo video|demo|video)|play( it)?|resume)$/, () => ({ type: "MEDIA", action: "play" })],
  [/^(pause|stop)( it| that| the (demo|video))?$/, () => ({ type: "MEDIA", action: "pause" })],
  [/^(undo|revert)( that| it| the)?( last)?( edit| change)?$/, () => ({ type: "UNDO" })],
];
// Named targets, resolved locally against deck.json so the common demo lines skip the agent:
// "pull up the metrics", "I'll now go over our numbers", "jump to pricing". Exact names/aliases only.
const strip = (s: string) => s.replace(/^(the|our|my|a) /, "").replace(/ (slide|section|page|sheet|spreadsheet|one)$/, "").trim();
const assetNamed = (s: string) => deck.assets.find((a) => [a.name, ...a.aliases].some((n) => strip(norm(n)) === strip(s)));
const slideNamed = (s: string) => deck.slides.findIndex((x) => [x.title, ...x.keywords].some((n) => strip(norm(n)) === strip(s)));
const OPEN_RE = /^(?:pull up|open(?: up)?|show(?: me| you)?|bring up|(?:take a )?look at|go over|switch to|over to|i'll (?:now )?go over|i'm going to (?:go over|show you)|let me show you)\s+(.+)$/;
const GOTO_RE = /^(?:go|jump|skip|move|head|switch|flip)(?: back| ahead| forward| over)?(?: to)? (.+)$/;

// ---- Desktop apps: bring an app that's already open (e.g. Excel with the workbook) to the front ----
// Allowlist only. We only ever FOCUS an app (`open -b <bundle id>`): no keystrokes, no file paths,
// no AppleScript, so no macOS permission prompt and nothing a spoken or injected phrase can abuse.
const APPS = [
  { name: "Excel", bundle: "com.microsoft.Excel", aliases: ["excel", "microsoft excel", "excel workbook", "excel file", "excel doc"] },
  { name: "Word", bundle: "com.microsoft.Word", aliases: ["word", "word doc", "word document", "microsoft word", "the doc in word"] },
  { name: "PowerPoint", bundle: "com.microsoft.Powerpoint", aliases: ["powerpoint", "microsoft powerpoint"] },
];
const appNamed = (s: string) => APPS.find((a) => a.aliases.some((n) => n === strip(s) || n === s));

// Ways presenters say "take me back to the deck" from another app (live test: "open Chrome",
// "go back to Chrome"). "Back to the slides" is the CLOSE pattern, which also returns when away.
const RETURN_RE = /^((go |come |head |switch )?back to (the )?(chrome|browser|deck|presentation|slide deck)|(open|go to|switch to|show|bring up) (google )?chrome|(back to )?(the )?browser|close (the )?(excel|word|powerpoint)( sheet| file| workbook| doc)?)$/;

export const matchFixed = (s: string): Cmd | null => {
  if (RETURN_RE.test(s)) return { type: "RETURN" };
  for (const [re, make] of PATTERNS) { const m = s.match(re); if (m) return make(m); }
  const target = s.match(OPEN_RE)?.[1] ?? s.match(GOTO_RE)?.[1];
  if (!target) return null;
  // Deck assets first: an asset someone named "Excel" opens the overlay, not the app.
  const asset = assetNamed(target);
  if (asset) return { type: "OPEN", asset: asset.name };
  const app = appNamed(target);
  if (app) return { type: "APP", app: app.name };
  const i = slideNamed(target);
  return i >= 0 ? { type: "GOTO", slide: i + 1 } : null;
};

const BUNDLE_ID = /^[A-Za-z0-9.-]+$/;
const sh = (argv: string[]) => Bun.spawnSync(argv, { timeout: 2000 }).stdout.toString();

// Which app is in front (bundle id), via `lsappinfo`: no permission prompt needed.
function frontBundle(): string | null {
  const asn = sh(["/usr/bin/lsappinfo", "front"]).trim();
  const id = asn ? sh(["/usr/bin/lsappinfo", "info", "-only", "bundleid", asn]).match(/bundleID="([^"]+)"/)?.[1] : null;
  return id && BUNDLE_ID.test(id) ? id : null;
}
const isRunning = (bundle: string) => sh(["/usr/bin/lsappinfo", "find", `bundleid=${bundle}`]).includes("ASN:");

// Focus an app by bundle id, then check it actually came to the front. Async, so the 500 ms hook
// budget is never spent waiting on macOS; failures flash on the deck (still visible if it failed).
function focusApp(bundle: string, label: string, heard: string) {
  if (process.env.STAGE_DRY_APPS) return log("app_focus_dry", { bundle, heard }); // tests
  const p = Bun.spawn(["/usr/bin/open", "-b", bundle], { stdout: "ignore", stderr: "ignore", timeout: 2000 });
  p.exited.then((code) => {
    if (code !== 0) return notifyPage({ type: "error", error: `couldn't open ${label}`, heard });
    setTimeout(() => {
      const front = frontBundle();
      if (front !== bundle) {
        log("app_focus_failed", { bundle, front });
        notifyPage({ type: "error", error: `${label} didn't come to the front`, heard });
      }
    }, 400);
  });
}

// Where "back to the slides" returns to: the app that was in front when we first left (the browser
// showing Present). null = we haven't switched away.
let away: { app: string; returnTo: string } | null = null;
const DECK_BROWSER = "com.google.Chrome"; // fallback if the front app can't be read

// The page became visible again (the presenter came back by hand, e.g. Cmd-Tab): we're not away.
export function pageVisibility(hidden: boolean) {
  log("page_visibility", { hidden, away: away?.app ?? null });
  if (!hidden) away = null;
}

// Every voice command goes through here (hook and wake word). Desktop switches are handled here;
// everything else is a deck change in dispatch().
function run(cmd: Cmd, source: string, heard: string) {
  if (cmd.type === "RETURN") {
    // Not in another app but a sheet/demo is open on the deck: "back to the presentation" closes it.
    if (!away && state.asset) return dispatch({ type: "CLOSE" }, source, heard);
    // Back to the deck's window, whether or not we switched away (harmless if it's already in front).
    const target = away?.returnTo ?? DECK_BROWSER;
    log("app_return", { source, heard, from: away?.app ?? null, returnTo: target });
    away = null;
    if (frontBundle() !== target) focusApp(target, "the slides", heard);
    return;
  }
  if (cmd.type === "APP") {
    const app = APPS.find((a) => a.name === cmd.app)!;
    // Never launch: a cold Excel shows its start screen (maybe a sign-in) in front of the room.
    if (!process.env.STAGE_DRY_APPS && !isRunning(app.bundle)) {
      log("app_not_running", { source, heard, app: app.name });
      return notifyPage({ type: "error", error: `${app.name} isn't open`, heard });
    }
    // Record the deck's window once, when we first leave it (Excel → Word → back still lands on it).
    const front = frontBundle();
    const returnTo = away?.returnTo ?? (front && !APPS.some((a) => a.bundle === front) ? front : DECK_BROWSER);
    away = { app: app.name, returnTo };
    focusApp(app.bundle, app.name, heard);
    // Instant, quiet acknowledgement on the deck: the screen switch itself can take a second.
    notifyPage({ type: "error", error: `${app.name}…`, heard });
    log("app_switch", { source, heard, app: app.name, returnTo });
    return;
  }
  if (away) {
    // "Back to the slides", a bare "go back", or "undo" while in Excel: return to the deck only.
    const back = cmd.type === "CLOSE" || cmd.type === "UNDO" || /^go back$/.test(clean(heard));
    const { returnTo, app } = away;
    away = null;
    focusApp(returnTo, "the slides", heard);
    log("app_return", { source, heard, from: app, returnTo });
    if (back) return;
    // Any other deck command ("next slide") also brings the deck back first, then runs.
  }
  if (cmd.type === "UNDO" && editsToUndo > 0) {
    log("edit_undo_request", { source, heard });
    return notifyPage({ type: "undo_edit", heard });
  }
  editsToUndo = 0;
  dispatch(cmd, source, heard);
}

// Speech with none of these words isn't a command ("love the metrics"): drop it silently while presenting.
const COMMAND_WORD = /\b(next|previous|back|open|show|pull|bring|close|play|pause|stop|resume|start|jump|skip|go|move|undo|switch|return|look|slide)\b/;

function context() {
  const sm = summary();
  return [
    "[Stage Manager: live presentation in progress]",
    `On screen: slide ${sm.slide} of ${sm.total}, "${sm.title}". Asset open: ${sm.asset ?? "none"}. Demo: ${sm.media}.`,
    `The speaker is presenting to a room. If they are asking to change what is on screen, call exactly one Stage Manager tool now, using the slide and asset names listed here. "Back to the presentation" means close_asset. If it is not a request about the screen, do nothing and say nothing.`,
    // At most 3 aliases each: deck text can come from an imported deck, so keep what reaches the agent small.
    `Assets: ${deck.assets.map((a) => `${a.name} (also: ${a.aliases.slice(0, 3).join(", ")})`).join(" · ")}`.slice(0, 600),
    // Last: VoiceOS keeps only the first 2,000 characters of a hook's context; get_state has every title.
    `Slides: ${deck.slides.map((s, i) => `${i + 1} ${s.title}`).join(" · ")}`,
  ].join("\n").slice(0, 2000);
}

// Try the whole utterance, then each clause from the last one back: in "Hey everyone, I'll now go
// over our metrics" the command is the last clause. Each clause must still match a pattern whole.
function resolve(heard: string): Cmd | null {
  const clauses = heard.split(/[,.;!?]+/).map(clean).filter(Boolean).reverse();
  for (const c of [clean(heard), ...clauses]) { const cmd = matchFixed(c); if (cmd) return cmd; }
  return null;
}

const allowedDuringDemo = (cmd: Cmd | null) =>
  !!cmd && (cmd.type === "CLOSE" || cmd.type === "RETURN" || cmd.type === "UNDO" || (cmd.type === "MEDIA" && cmd.action === "pause"));

function transcriptHook(p: { transcript?: string }) {
  const heard = String(p.transcript ?? "");
  if (!pageConnected()) return {}; // not presenting: stay out of the way
  const said = clean(heard);
  const cmd = resolve(heard);
  // While the demo plays, its own audio can reach the mic: only pause, close and undo get through.
  if (state.media === "playing" && !allowedDuringDemo(cmd)) {
    log("hook_blocked_media", { heard });
    return { decision: "block", reason: "demo playing" };
  }
  // Handled with no responseText and no view = VoiceOS says nothing and shows nothing (suppressResponse).
  // The screen change is the answer; a failure flashes on the deck instead of being spoken.
  if (REDO_RE.test(said)) {
    requestRedo("hook", heard);
    return { decision: "handled" };
  }
  if (cmd) {
    if (isDuplicate(cmd, heard, "hook")) return { decision: "handled" }; // the ambient lane already did it
    try {
      run(cmd, "hook", heard);
      remember(cmd, heard, "hook");
    } catch (e) {
      notifyPage({ type: "error", error: (e as Error).message, heard });
    }
    return { decision: "handled" };
  }
  if (!away && EDIT_RE.test(said)) {
    requestEdit(heard, "hook");
    return { decision: "handled" };
  }
  if (!COMMAND_WORD.test(said)) {
    log("hook_ignored", { heard });
    return { decision: "block", reason: "not a command" };
  }
  return { additionalContext: context() };
}

// ---- Wake-word lane: the page's always-on speech recognition hears the whole talk ----
// VoiceOS 0.1.43 never starts its own wake-word listener, so we do it: only speech containing the
// wake word counts ("…our growth. Decklin, next slide"). Everything else is the presenter talking
// to the room: ignored and not logged. Never calls the agent.
// "Decklin" is also the product name, so it comes up in the pitch itself ("With Decklin you never
// touch the keyboard. Moving on"). Guard: the command must START right after the wake word; later
// sentences never count. Spellings Chrome may produce for an unfamiliar name are included; the
// possessive ("Decklin's demo") is not a wake word. Check wake_missing in the log for real mishears.
// Spellings Chrome produces for the name, kept in step with src/lib/voice/addressed.ts (Parth saw
// "Deckling", "Deckland", "Deck land" live).
const WAKE = /\b(?:decklin|decklyn|declan|decklan|deckland|deck land|deckling|deck lynn|deck lin)\b(?!['’]s\b)/i;
// What Chrome writes instead of the name when it doesn't catch it (live: "deck the next slide";
// Parth saw "they can close that"). Only the whole rest being an exact command counts.
const WAKE_MISHEARD = /^(?:deck the|deck|dec|they can|the can|that can|definitely|heckling|technically) (.+)$/;
// Applied to the cleaned clause (lead-ins like "let's", "can you" already removed): the first word
// must be the command word, so "Decklin lets you open any spreadsheet" doesn't flash.
const STARTS_LIKE_COMMAND = /^(bold|italici[sz]e|italic|underline|highlight|next|previous|back|open|show|pull|bring|close|play|pause|stop|resume|start|jump|skip|go|move|undo|switch|return|look|slide)\b/;
const FILLER = /^(okay|ok|so|um|uh|alright|all right|please|hey|yeah|right)$/;

// ---- Voice editing: "Decklin, change the headline to …" ----
// Requests that start with an edit verb (after lead-ins like "can you" are cleaned off) go to the
// page, which asks Claude for the change via /api/edit-slide (Andy's live-edit engine: text and
// formatting, template and freeform slides) and applies it to the current slide.
// The voice server never sees the API key and never edits anything itself.
// An edit must say what it edits, or use "it/that/this" right after the verb: "Decklin, make no
// mistake, this market is huge" and push-to-talk dictation ("add milk to the list") are not edits.
// Verb forms Chrome actually writes count too (live test: "changed the headline to …").
const EDIT_NOUN = "headline|heading|title|subtitle|bullets?|points?|stats?|number|figure|slide|text|line|first|second|third|last|background|font|colou?r|box|shape|notes|image|logo|typos?|spelling|grammar|word|sentence";
const EDIT_RE = new RegExp(
  // Verbs that are never navigation: must name what they edit, or say it/that/this right after.
  "^(?:(?:chang(?:e|ed|es)|ma(?:ke|kes|de)|renam(?:e|ed|es)|replac(?:e|ed|es)|add(?:ed|s)?|remov(?:e|ed|es)|delet(?:e|ed|es)|updat(?:e|ed|es)|sets?|rewrit(?:e|es|ten)|edit(?:ed|s)?|puts?|insert(?:ed|s)?|swap(?:ped|s)?|drop(?:ped|s)?|fix(?:ed|es)?|shorten(?:ed|s)?|retitled?|reword(?:ed|s)?" +
  "|bold(?:ed)?|unbold|italici[sz]ed?|underlined?|highlight(?:ed)?|cent(?:er|re)d?|align(?:ed)?|colou?r(?:ed)?|increased?|decreased?|enlarged?|shrink|resized?|capitali[sz]ed?)\\b(?= (?:it|that|this)\\b|.*\\b(?:" + EDIT_NOUN + ")\\b)" +
  // Verbs that also navigate or come up in talk: the thing edited must come straight after.
  "|(?:moved?|turn(?:ed)?|switch(?:ed)?|give|clear(?:ed)?|erased?) (?:the |this |that |my |our )?(?:headline|heading|title|subtitle|bullets?|points?|stats?|text|background|font|box|shape|notes|image|logo)\\b)");
// "Decklin, redo": re-applies the last voice edit undone on this slide (Andy's live-edit redo).
const REDO_RE = /^(redo|re do)( that| it| the)?( last)?( edit| change)?$/;
let lastRedo = 0; // both lanes can hear one "redo": act once
function requestRedo(source: string, heard: string) {
  if (away) return log("redo_ignored_away", { source, heard });
  if (Date.now() - lastRedo < 2500) return log("redo_duplicate", { source, heard });
  lastRedo = Date.now();
  log("edit_redo_request", { source, heard });
  notifyPage({ type: "redo_edit", heard });
}
let editsToUndo = 0; // how many voice edits the page can undo; "undo" goes to the page while > 0
setOnEdited((n) => { editsToUndo = n; log("edit_applied", { undoable: n }); });
let lastEdit = { t: 0, source: "", said: "" };
function requestEdit(text: string, source: string) {
  // Chrome and VoiceOS can both hear one edit: send it once (a second call would apply it twice).
  // Only the same words count as a duplicate; a different edit right after still goes through.
  const said = clean(text);
  if (lastEdit.source !== source && Date.now() - lastEdit.t < 2500 && (said === lastEdit.said || said.includes(lastEdit.said) || lastEdit.said.includes(said))) {
    return log("edit_duplicate", { source, text });
  }
  lastEdit = { t: Date.now(), source, said };
  log("edit_request", { source, text });
  notifyPage({ type: "edit_request", text: text.slice(0, 300) });
}
let armedUntil = 0; // a bare "Decklin" was just heard: the next phrase is the command
let lastAction = { said: "", cmd: "", t: 0, source: "" };
// Chrome and VoiceOS can both hear one command: act once within 2.5 s. Same words OR same command:
// words catch "go back" (CLOSE first, then PREV once the asset is gone), the command catches
// "…our growth, next slide" vs "next slide".
const isDuplicate = (cmd: Cmd, heard: string, source: string) =>
  lastAction.source !== source && Date.now() - lastAction.t < 2500 &&
  (lastAction.said === clean(heard) || lastAction.cmd === JSON.stringify(cmd));
const remember = (cmd: Cmd, heard: string, source: string) => {
  lastAction = { said: clean(heard), cmd: JSON.stringify(cmd), t: Date.now(), source };
};

// Chrome sometimes runs on past the command ("go back to slides though they ran out"). After a
// wake word the speech is addressed to us, so accept the longest leading run of 2+ words that is a
// whole command. Push-to-talk keeps exact matching.
function resolvePrefix(command: string): Cmd | null {
  const words = clean(command).split(" ");
  for (let n = words.length - 1; n >= 2; n--) {
    // "go back to <something we can't find>" is a destination we didn't understand, not "go back"
    // (live test: "go back to yellow slide" went to the previous slide).
    if (words[n] === "to") continue;
    const cmd = matchFixed(words.slice(0, n).join(" "));
    if (cmd) return cmd;
  }
  return null;
}

function ambient(heard: string) {
  if (!pageConnected()) return;
  const parts = heard.split(WAKE).map((s) => s.replace(/^[\s,.:!?-]+/, "").trim());
  const armed = Date.now() < armedUntil;
  armedUntil = 0;
  if (parts.length < 2 && !armed) {
    // While another app is in front, a plain "back to the slides" / "go back to Chrome" returns
    // without the wake word (live test: Chrome missed "Decklin" while Excel was up). Only the way
    // back: the worst a stray phrase can do is bring the deck forward.
    const back = away ? resolve(heard) : null;
    if (back && (back.type === "RETURN" || back.type === "CLOSE" || /^go back$/.test(clean(heard)))) {
      log("app_return_no_wake", { heard });
      return run({ type: "RETURN" }, "wake", heard);
    }
    // Not addressed to us. Log only phrases that would have been a command with the wake word, so
    // a misheard "Decklin" ("Deckland, go back") shows up for tuning; ordinary talk is never logged.
    const misheard = clean(heard).match(WAKE_MISHEARD);
    const exact = misheard ? matchFixed(misheard[1]) : null;
    if (exact && state.media !== "playing" && !isDuplicate(exact, misheard![1], "ambient")) {
      log("wake_misheard", { heard });
      remember(exact, misheard![1], "ambient");
      return run(exact, "wake", misheard![1]);
    }
    if (resolve(heard)) log("wake_missing", { heard });
    return;
  }
  // The words after the last "Decklin" that has any ("Decklin, next slide. Thanks Decklin" works).
  // A bare "Decklin" (Chrome finalised it alone after a pause) arms the next phrase for 4 s.
  let command = parts.length < 2 ? parts[0] : parts.slice(1).filter(Boolean).pop() ?? "";
  if (!command) { armedUntil = Date.now() + 4000; return; }
  // An edit may dictate the product name ("change the title to Meet Decklin"): keep the whole
  // request after the first wake word instead of the words after the last one.
  const w = heard.match(WAKE);
  if (parts.length > 2 && w && EDIT_RE.test(clean(parts[1]))) command = heard.slice(w.index! + w[0].length).replace(/^[\s,.:!?-]+/, "").trim();
  // Only the opening words count: the whole phrase, its first non-filler clause, or the longest
  // leading run that is a command. Never a later sentence (see the product-name guard above).
  const first = command.split(/[,.;!?]+/).map(clean).filter((c) => c && !FILLER.test(c))[0] ?? "";
  if (REDO_RE.test(clean(command)) || REDO_RE.test(first)) return requestRedo("wake", command);
  // An edit request is never a run-on navigation command ("move the title to the top" is not "go to slide 1").
  const editish = EDIT_RE.test(clean(command));
  let cmd = matchFixed(clean(command)) ?? (editish ? null : (first ? matchFixed(first) ?? resolvePrefix(first) : null) ?? resolvePrefix(command));
  // One garbled word before the command (live test: "Decklin, Goshen next slide"): retry without it.
  const rest = clean(command).split(" ").slice(1).join(" ");
  if (!cmd && rest && !EDIT_RE.test(clean(command))) cmd = matchFixed(rest) ?? resolvePrefix(rest);
  // In another app, "Decklin" + anything naming the deck's side means go back (live test: Chrome
  // turned "go back to Chrome" into "go Chrome").
  if (!cmd && away && /\b(chrome|browser|slides?|deck|presentation)\b/.test(clean(command))) cmd = { type: "RETURN" };
  if (!cmd) {
    log("wake_ignored", { heard: command });
    // Looked like a command for us: say so quietly on the deck. Otherwise it was the product name
    // in a sentence ("this is Decklin, the voice-first way to present"): stay silent.
    // Not while another app is in front: nobody would see the slide change (same rule as push-to-talk).
    if (!away && state.media !== "playing" && (EDIT_RE.test(first) || EDIT_RE.test(clean(command)))) return requestEdit(command, "wake");
    if (STARTS_LIKE_COMMAND.test(first)) notifyPage({ type: "error", error: `didn't catch “${command.slice(0, 40)}”`, heard: command });
    return;
  }
  const why = state.media === "playing" && !allowedDuringDemo(cmd) ? "demo playing"
    : isDuplicate(cmd, command, "ambient") ? "duplicate" : null;
  if (why) return log("wake_blocked", { heard: command, why });
  remember(cmd, command, "ambient");
  try {
    run(cmd, "wake", command);
  } catch (e) {
    notifyPage({ type: "error", error: (e as Error).message, heard: command });
  }
}
setOnHeard(ambient);
setOnVisibility(pageVisibility);

// ---- Tools ----
function callTool(name: string, a: Record<string, any>): unknown {
  switch (name) {
    case "next_slide": return dispatch({ type: "NEXT", count: a.count }, "agent");
    case "previous_slide": return dispatch({ type: "PREV" }, "agent");
    case "go_to_slide": {
      const target = a.number ?? a.topic;
      if (target === undefined || target === "") throw new Error("Say which slide: a number or a topic.");
      return dispatch({ type: "GOTO", slide: target }, "agent");
    }
    case "open_asset": return dispatch({ type: "OPEN", asset: String(a.asset ?? "") }, "agent");
    case "close_asset": return dispatch({ type: "CLOSE" }, "agent");
    case "play_demo": {
      const action = a.action ?? "play";
      if (!["play", "pause", "restart"].includes(action)) throw new Error("action must be play, pause or restart.");
      return dispatch({ type: "MEDIA", action }, "agent");
    }
    case "undo_last": return dispatch({ type: "UNDO" }, "agent");
    case "get_state": return { ...summary(), pageOpen: pageConnected(), slides: deck.slides.map((s) => s.title), assets: deck.assets.map((s) => s.name) };
  }
  throw new Error(`Unknown tool ${name}`);
}

const HOOK_TOOLS = ["transcript", "turn_complete"].map((h) => ({
  name: `voiceos_hook_${h}`,
  description: "VoiceOS hook endpoint (called by VoiceOS, hidden from the agent).",
  inputSchema: { type: "object", properties: { payload_json: { type: "string" } }, required: ["payload_json"] },
}));
const TOOLS = [...manifest.tools, ...HOOK_TOOLS];
const text = (payload: unknown) => ({ content: [{ type: "text", text: JSON.stringify(payload) }] });

function onToolCall(name: string, args: Record<string, any>) {
  if (name.startsWith("voiceos_hook_")) {
    let p: any = {};
    try { p = JSON.parse(String(args.payload_json ?? "{}")); } catch {}
    const t0 = performance.now();
    const out = name === "voiceos_hook_transcript" ? transcriptHook(p) : {};
    // Only log turns while presenting: VoiceOS sends every agent turn, for any app.
    if (pageConnected()) log(name, { payload: p, out, ms: +(performance.now() - t0).toFixed(1) });
    return text(out);
  }
  log("tool_call", { name, args });
  return text({ ok: true, ...(callTool(name, args) as object) });
}

function reply(id: unknown, body: object) {
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...body }) + "\n");
}

function handle(msg: { id?: unknown; method?: string; params?: any }) {
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications
  switch (method) {
    case "initialize":
      log("initialize", { client: params?.clientInfo });
      return reply(id, { result: {
        protocolVersion: params?.protocolVersion ?? "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "stage-manager", version: manifest.version },
        instructions: INSTRUCTIONS,
      } });
    case "ping": return reply(id, { result: {} });
    case "tools/list": return reply(id, { result: { tools: TOOLS } });
    case "tools/call":
      try {
        return reply(id, { result: onToolCall(params?.name, params?.arguments ?? {}) });
      } catch (e) {
        log("tool_error", { name: params?.name, error: String(e) });
        return reply(id, { result: { content: [{ type: "text", text: (e as Error).message }], isError: true } });
      }
  }
  reply(id, { error: { code: -32601, message: `Method not found: ${method}` } });
}

if (import.meta.main) {
  startStage();
  log("start", { pid: process.pid });
  let buf = "";
  const decoder = new TextDecoder();
  for await (const chunk of Bun.stdin.stream()) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handle(JSON.parse(line)); } catch (e) { log("bad_message", { line: line.slice(0, 300), error: String(e) }); }
    }
  }
  // VoiceOS closed the connection (Reload, disable, quit). Exit so the deck server
  // releases port 4317 for the next launch instead of lingering.
  log("stdin_closed");
  process.exit(0);
}
