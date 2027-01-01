// Copies the files the desktop app shares with the website into ui/. Never edit the copies.
//   node sync-ui.mjs          copy
//   node sync-ui.mjs --check  only list copies that are out of date (exit 1 if any)
import fs from "node:fs";
const SITE = new URL("../site/", import.meta.url), UI = new URL("ui/", import.meta.url);
export const FILES = { "assets/fg.css": "fg.css", "assets/icons.js": "icons.js", "assets/theme.js": "theme.js", "assets/i18n.js": "i18n.js", "assets/story.js": "story.js", "assets/logo.svg": "logo.svg",
  "app/ble.js": "ble.js", "../netlify/functions-src/risk.mjs": "risk.mjs", "vendor/esptool.js": "vendor/esptool.js", "vendor/esptool.LICENSE": "vendor/esptool.LICENSE" };
export const stale = () => Object.entries(FILES).filter(([a, b]) => { const to = new URL(b, UI); return !fs.existsSync(to) || !fs.readFileSync(new URL(a, SITE)).equals(fs.readFileSync(to)); }).map(([, b]) => b);
export function sync() { fs.mkdirSync(new URL("vendor/", UI), { recursive: true }); const s = stale(); for (const [a, b] of Object.entries(FILES)) if (s.includes(b)) fs.copyFileSync(new URL(a, SITE), new URL(b, UI)); return s; }
if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  const check = process.argv.includes("--check"), s = check ? stale() : sync();
  console.log(s.length ? (check ? "out of date: " : "copied: ") + s.join(", ") : "ui/ is in step with the website");
  if (check && s.length) process.exit(1);
}
