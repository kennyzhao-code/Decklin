// Deploy Stage Manager into the VoiceOS app folder made by Apps > Custom > Create.
// Bundles server.ts + stage.ts + deck.json + deck.html into ONE server.ts, because VoiceOS
// keeps only a fixed set of file names when it copies an app (Edit, Publish, share).
// Keeps the installed app's id, runtime and icon so VoiceOS still recognises it.
// Usage: bun deploy.ts [app-folder]   then toggle the app off/on (or restart VoiceOS).
import { rmSync } from "node:fs";
import { homedir } from "node:os";

// Default target: the installed custom app VoiceOS itself points at (its config's dirPath).
const config = await Bun.file(`${homedir()}/Library/Application Support/VoiceOS/config.json`).json().catch(() => ({}));
const custom = (config.installedIntegrations ?? []).filter((i: any) => String(i.dirPath ?? "").includes("/custom-mcps/"));
let dest = process.argv[2];
if (!dest) {
  if (custom.length !== 1) {
    console.error(`Pass the app folder to deploy into. Installed custom apps: ${custom.map((i: any) => i.dirPath).join(", ") || "none"}`);
    process.exit(1);
  }
  dest = custom[0].dirPath as string;
}

// Never deploy over our own source (the bundle replaces server.ts and deletes the other files).
if (!dest.includes("/custom-mcps/")) {
  console.error(`Not a VoiceOS app folder: ${dest}`);
  process.exit(1);
}

const build = await Bun.build({ entrypoints: [`${import.meta.dir}/server.ts`], target: "bun" });
if (!build.success) {
  console.error(build.logs.join("\n"));
  process.exit(1);
}

const installed = await Bun.file(`${dest}/voiceos.integration.json`).json();
const ours = await Bun.file(`${import.meta.dir}/voiceos.integration.json`).json();
const merged = { ...ours, id: installed.id, runtime: installed.runtime, icon: installed.icon, publisher: installed.publisher };
// VoiceOS rejects the whole manifest on this, and only says so in a toast.
if (merged.summary.length > 140) {
  console.error(`summary is ${merged.summary.length} chars; VoiceOS allows at most 140.`);
  process.exit(1);
}

await Bun.write(`${dest}/server.ts`, await build.outputs[0].text());
await Bun.write(`${dest}/voiceos.integration.json`, JSON.stringify(merged, null, 2) + "\n");
for (const f of ["stage.ts", "deck.json", "deck.html"]) rmSync(`${dest}/${f}`, { force: true }); // leftovers from older deploys
console.log(`Deployed to ${dest} (id ${merged.id}). Now toggle the app off and on in VoiceOS.`);
