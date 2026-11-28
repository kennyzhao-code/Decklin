/**
 * The typed edit box in Practice: does this read like navigation ("next slide") rather than an edit?
 * Spoken requests are routed by the voice server (voice/stage-manager/server.ts), which owns the
 * wake word, the product-name guard and the edit-vs-navigation rule.
 */
const LEAD_IN =
  /^(?:(?:okay|ok|so|um|uh|hey|please|now|alright|can you|could you|would you|will you|let's|lets|i want you to|i'd like you to|go ahead and)\s*,?\s*)+/i;
const NAVIGATION =
  /^(next|previous|prev|back|go\b|first slide|last slide|jump|skip|open|pull up|bring up|close|play|pause|stop|resume|return|move on|move to (the )?(next|previous|first|last|slide)|show (me )?(the )?(metrics|demo|sheet|spreadsheet|numbers))/i;

export const looksLikeNavigation = (text: string) => NAVIGATION.test(text.trim().replace(LEAD_IN, ""));
