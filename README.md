# FeedGuard: the whole platform

FeedGuard is a probe you push into a sack of cattle feed. Every 15 minutes it measures CO₂, humidity and temperature, learns how that sack normally "breathes", and warns before the feed goes mouldy. Mouldy feed can carry aflatoxin B1, which reaches the milk as aflatoxin M1. By KhetLabs, for the FALI e+ programme. Built on the structure of its sister project, [BerryTwin](https://github.com/RKTHEGOAT837/berrytwin).

**FeedGuard is an early warning. It does not measure aflatoxin; only a lab test does.**

| Part | Folder | What it is |
|---|---|---|
| Company site, farmer app, dairy app, admin portal, simulator | `site/` | Static pages: `/`, `/app/`, `/app/sim/`, `/dairy/`, `/admin/`, `/log/`, `/support/`, `/download/`, `/legal/` |
| Server | `netlify/functions-src/` | One Netlify Function at `/api/*`; data in Netlify Blobs (store `feedguard`); email through Brevo; push through Expo |
| Probe firmware | `firmware/FeedGuard/` | ESP32-C3. Alarm logic in `risk.h`. Built files in `site/firmware/` |
| Farmer phone app "FeedGuard" | `mobile/` | Expo: walkthrough, video, farmer app, Bluetooth, push |
| Dairy phone app "FeedGuard Dairy" | `dairy/` | Expo: join farms by code, states, logs, map, visit notes |
| Windows and Mac app | `desktop/` | Electron: farmer app plus developer tools |
| Contract | `docs/CONTRACT.md` | API, Bluetooth, rows, states, languages |
| Decisions, handover | `docs/` | `DECISIONS.md`, `HANDOVER.md` |
| Tests | `test/` | See below |

**Where FeedGuard runs.** The website shows only the simulation (`/app/sim/`). Real use (signing in, probes, sacks, alerts) happens in the apps: the Android apps, the Windows and Mac app, and on iPhone and iPad the Home Screen web apps added from Safari at `/iphone/` and `/iphone/dairy/`. Opened in an ordinary browser, `/app/` and `/dairy/` show where to get the app (`site/assets/gate.js`); on `localhost`, or with `?gate=1`, the tests can reach both sides. Shared log links (`/log/`) and the admin portal still open in any browser. The public pages use the BerryTwin look: `site/assets/web.css` and `site/assets/motion.js`.

Live address: **https://feedguard-khetlabs.netlify.app** (see `docs/HANDOVER.md` for whether it is up yet).

## How the pieces talk
```
 probe ──farm Wi-Fi or phone hotspot──► POST /api/ingest     (rows in; settings, time, "new firmware?" back)
   ▲
   └──Bluetooth (press the button)──► phone app, desktop app or Chrome ──► /api/devices/<id>/upload
 farmer app, dairy app ◄──► /api (emailed 6-digit codes)      admin portal ◄──► /api/admin/* (separate 12-hour sessions)
```
The light and buzzer work with no phone and no internet.

## Server code without Netlify deploys
`.github/workflows/pages.yml` publishes `site/` and the server code to GitHub Pages on every push to `main`. The Netlify function is a small loader: it fetches the newest server code, checks its SHA-256 against the manifest, and runs it. If GitHub is unreachable it uses the last good copy in Blobs, then the copy built into the deploy. Only changes to `netlify/functions-src/api.mjs` or `netlify.toml` need a Netlify deploy. `FG_REMOTE_CODE=off` switches the loader to the built-in copy.
**Anyone who can push to `main` can change the live server**, so give write access only to people you trust, with 2-step sign-in on.

## First deploy
1. GitHub: push to `main`; Settings → Pages → Source: **GitHub Actions**.
2. Netlify: new project from this repo, name **`feedguard-khetlabs`** exactly. No build command.
3. Netlify → Project configuration → Environment variables (scope: Functions). Paste them yourself, never in chat or code:
   `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` (a sender verified in Brevo), `FEEDGUARD_SUPPORT_EMAIL` (support inbox **and main owner of the admin portal**), optional `FEEDGUARD_ADMIN_EMAILS` (more admins, separated by commas), optional `EXPO_ACCESS_TOKEN`.
4. Netlify → Access & security → Visitor access: turn the team login off. Redeploy.
5. Brevo → Security → Authorised IPs: off (Netlify has no fixed IP).
6. Open `/admin/`, sign in, Email → **Check + send test**. Then Admins → add the second admin.

## Updating
| What | How |
|---|---|
| Website, apps' screens, server | `git push` |
| Phone app code | `npx eas update --branch production --message "…"` |
| Phone and desktop builds | raise `version`, push: GitHub Actions builds them and attaches them to a release; then Admin → App releases (address + SHA-256) |
| Firmware | raise `FW_VERSION`, `tools/build-firmware.sh`, then push, or upload in Admin → Firmware (beta first) |

## Firmware
Arduino-ESP32 3.1.3, NimBLE-Arduino 2.3.4, ArduinoJson 7.3, Sensirion I2C SCD4x 1.1. Board ESP32C3 Dev Module, USB CDC On Boot enabled, Minimal SPIFFS. Size 1.51 MB, 77% of the slot.

| Signal | Pin |
|---|---|
| SCD41 (or SCD40) | SDA GPIO6, SCL GPIO7, 3.3 V |
| Button to GND | GPIO3 (BOOT works only while awake) |
| RGB light, common cathode, 1 kΩ each | red GPIO4, green GPIO5, blue GPIO10 |
| Active buzzer through an NPN transistor | GPIO0 |
| Battery, 100k/100k divider + 100 nF | GPIO1 |

Button: press = status, battery, Bluetooth 90 s, buzzer quiet 12 h. Hold 2 s = pairing. Hold 6 s = new sack.
First flash: `site/firmware/feedguard-1.0.0-merged.bin` at 0x0, or the USB flasher in the desktop app.

### Battery life (calculated, not measured)
`python3 tools/battery.py`, 2,600 mAh cell, 80% used, no sun:
```
SCD41: 8.9 mAh a day, 234 days (7.7 months)
   readings 4.91, asleep (board) 1.44, asleep (sensor) 0.01, Wi-Fi sync 1.67, button + Bluetooth 0.88, light held on 0.00
SCD41, no Wi-Fi: 7.2 mAh a day, 288 days (9.5 months)
   readings 4.91, asleep (board) 1.44, asleep (sensor) 0.01, Wi-Fi sync 0.00, button + Bluetooth 0.88, light held on 0.00
SCD40: 15.8 mAh a day, 132 days (4.3 months)
   readings 7.03, asleep (board) 1.44, asleep (sensor) 4.80, Wi-Fi sync 1.67, button + Bluetooth 0.88, light held on 0.00
SCD41, red light on all the time: 32.9 mAh a day, 63 days (2.1 months)
   readings 4.91, asleep (board) 1.44, asleep (sensor) 0.01, Wi-Fi sync 1.67, button + Bluetooth 0.88, light held on 24.00
SCD41, amber light on all the time: 56.9 mAh a day, 37 days (1.2 months)
   readings 4.91, asleep (board) 1.44, asleep (sensor) 0.01, Wi-Fi sync 1.67, button + Bluetooth 0.88, light held on 48.00
```
The SCD40 has no single-shot or sleep mode, so choose the SCD41. Remove the SuperMini's power LED.

## Tests
```
npm ci
test/run.sh                 # server: 80 end-to-end checks (SLOW=1 adds link expiry)
node test/risk.mjs          # alarm logic: firmware C++ and server JS on simulated sacks
test/firmware.sh            # firmware files and checksums
node tools/i18n-check.mjs   # translations
```

## Honest status
Nothing here has run on a real probe yet. Everything was tested on computers: the server with fake email, the alarm logic with sack curves we wrote ourselves, Bluetooth against a fake probe. Before a field trial, bench-test: SCD41 readings inside a real dry and a real damp sack, the alarm limits, the real battery current, and Bluetooth with real phones. The translations have not been read by native speakers. Details: `docs/HANDOVER.md`.
