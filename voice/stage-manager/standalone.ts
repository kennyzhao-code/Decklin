// Run the deck server without VoiceOS: bun standalone.ts
// Keyboard and the page's always-on speech recognition work; push-to-talk needs VoiceOS.
import "./server"; // registers the always-on (ambient) command lane; its stdio loop only runs under VoiceOS
import { URL_, startStage } from "./stage";

startStage();
console.log(`Deck server running without VoiceOS: ${URL_}`);
