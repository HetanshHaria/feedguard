# Decisions and assumptions

## Changes from the brief
| Brief | What was done | Why |
|---|---|---|
| The project partner is owner of everything and of the admin portal | **The owner of this repository is the main owner; the partner is second, as an admin** | Told so by the person running this, 1 Jan 2027 |
| Reuse the partner's Brevo account | A new FeedGuard Google account with its own Brevo account | Same |
| SCD40 in single-shot mode | Firmware supports both, and **the SCD41 is recommended** | Sensirion's library says single shot and power-down exist only on the SCD41/SCD43. The SCD40 is run in normal mode for three readings and then left idle, which costs about 40% of the battery life |
| The button can be the BOOT button | **Add a button on GPIO3 to GND.** BOOT does the same things, but only while the probe is awake | On the ESP32-C3 only GPIO0–5 can end a deep sleep; BOOT is GPIO9 |
| BerryTwin's owner sign-in works only in downloaded apps | The FeedGuard web app is the real app in any browser | The brief asks for an installable web app |

## Alarm logic (`firmware/FeedGuard/risk.h`, same in `netlify/functions-src/risk.mjs`)
All limits are **starting guesses** until a damp sack is tested against a dry one.
- Each reading is the median of the last five, so opening the sack or breathing on the probe (up to 30 minutes) gives no alarm. The cost is about 30 minutes of delay.
- Learning 24 h. If CO₂ already rises by more than 120 ppm during learning, the first 6 hours are taken as normal, so mould is not learned as normal. A sack at 2,500 ppm turns red even while learning.
- The baseline adapts slowly (about 5 days), only while green, and never more than 100 ppm above the learned level.
- Amber: 250 ppm above normal, or rising 40 ppm/h over 6 h, or 1,200 ppm, or RH ≥ 70% with ≥ 25 °C for 2 h. In the monsoon the damp-air rule may make most sacks amber: expect to tune it.
- Red: 900 ppm above normal, or 2,500 ppm, or clearly high for 36 h. **Red never clears by itself**: opening a mouldy sack lets the CO₂ out, and a falling number would look like "safe". It ends only with a new sack. Drying a red sack does not reset it: drying stops mould, but aflatoxin already made stays in the feed.
- The same code was tested on simulated curves written by us, not on real feed.

## Probe
- Amber and red stay lit in deep sleep (about 1 mA per colour through 1 kΩ). Learning blinks blue every 30 s; green blinks at each reading. While the light is held on the battery lasts about 2 months (red) or 5 weeks (amber) instead of about 7.
- The probe sleeps, so the phone can only find it after a button press (Bluetooth on for 90 s).
- Hold 2 s = pairing, hold 6 s = new sack, both on letting go.
- After a power cut the clock continues from the last stored row and is corrected at the next sync, so no row is lost.
- RGB red GPIO4, green GPIO5, blue GPIO10; buzzer GPIO0; battery GPIO1.
- Remove the SuperMini's power LED: it can use more than everything else together.

## Server
- If a probe sat in a sack offline before the farmer added the sack in the app, the earlier readings still belong to that sack.
- A long press in the field makes a new sack by itself, named "Sack N", for the farmer to fill in.
- Amber alerts in quiet hours are kept and sent at the first sync afterwards. Red ignores quiet hours.
- Alerts need a sync. A probe without Wi-Fi warns with its own light and buzzer; the phone hears when it syncs by Bluetooth.
- Simulated probes (`f00d…`) need no kit, at most 4 per account, and are left out of the village map.
- Map: opt-in, at least 3 farms per area and per supplier, positions rounded to about 1 km when stored and 5 km when shown.
- PDF export uses built-in fonts, which hold only Latin letters. Names in other scripts show as "[see web log]"; the web log shows them correctly and prints well.
- BerryTwin's shop (orders, payments) was left out: the brief asks for a contact form.

## Web address
`feedguard.netlify.app` belongs to another company's product, also called FeedGuard (a Google Shopping tool). We use **`feedguard-khetlabs.netlify.app`**. Create the Netlify project with the name `feedguard-khetlabs` exactly: the firmware, apps and server all point there. Before selling anything, check the name "FeedGuard" for trademarks.

## Logo and colours
The logo was made by the owner with Gemini (`brand/feedguard-logo.png`); `tools/brand.py` cuts every icon from it. The brief's amber `#F57F17` was replaced by the logo's colours: navy for buttons, deep green for brand areas, amber for accents. Buttons are navy, not green, so they are never mistaken for the "Fine" state.

## Website shows only the simulation (2 January 2027)
| Asked for | Done | Why |
|---|---|---|
| "Only simulation in website and real use in apps" | `/app/` and `/dairy/` run only inside the Android WebView (user agent `FeedGuard/`), the desktop app (Electron) and iPhone Home Screen apps (`navigator.standalone`). In a browser they show a signpost to the apps and the simulator. The simulator's live run is offered only inside the apps. | The browser pages stay useful as the thing the apps load; the signpost is a guide, not security, since the API still needs a sign-in. |
| "iPhone web apps that only open on Safari" | `/iphone/` and `/iphone/dairy/` show the Add to Home Screen steps only in Safari; other iPhone browsers are told to open the page in Safari. The Home Screen app starts at `/app/?iphone=1` or `/dairy/?iphone=1`. | Safari is the browser that adds real Home Screen apps on every iOS version. |
| Android browser install | Removed the web manifests from `/app/` and `/dairy/` | Android users get the APKs, so Chrome no longer offers to install a browser copy. |

