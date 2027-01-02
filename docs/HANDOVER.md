# Handover (1 January 2027)

No secrets, personal emails or names belong in this file: the repository is public.

## Addresses
| What | Where |
|---|---|
| Live site | https://feedguard-khetlabs.netlify.app (Netlify project `feedguard-khetlabs`; private until visitor access is opened) |
| Admin portal | https://feedguard-khetlabs.netlify.app/admin/ |
| Simulator for the judges | https://feedguard-khetlabs.netlify.app/app/sim/ |
| Code | https://github.com/HetanshHaria/feedguard |
| Website and server code host | GitHub Pages of this repo (source: GitHub Actions) |
| Android, Windows and Mac downloads | GitHub release `v1.0.0` |
| Expo, Google Drive, Brevo | not made yet |

## Done and tested (on computers only)
- Server: 82 API checks (`SLOW=1 test/run.sh`), on a local copy with fake email and push.
- Alarm logic: 36 checks on simulated sacks; the probe's C++ and the server's JS agree on every row.
- Probe firmware 1.0.0: compiles, 77% of its slot, checksums match.
- Farmer app and simulator: every screen in English, Gujarati, Tamil, Urdu and Malayalam; Bluetooth against a fake probe.
- Company site, dairy app, admin portal: 315 checks each in English and Gujarati.
- Desktop app: 41 checks in real Electron. Android apps: built by GitHub.
- Translations: 747 sentences in 12 languages, written by AI, **not read by native speakers**.

## Not done or not tested
- Anything with a real probe, a real sack, a real phone, real email, or push alerts.
- The live server end to end (needs email to sign in).
- The Windows installer and Mac build have not been installed by anyone. They are unsigned, so Windows and macOS will warn.
- iPhone: needs a paid Apple developer account. Until then iPhones use the web app.
- Admin portal, desktop developer tools and legal texts are in English only.

## Next steps, in order
1. The FeedGuard Gmail is made (2 January 2027). An adult opens the Brevo account with it.
2. Netlify → Environment variables (Functions scope): `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `FEEDGUARD_SUPPORT_EMAIL` (**this address is the main owner of the admin portal**). Redeploy.
3. Brevo → Security → Authorised IPs: off.
4. `/admin/` → Email → Check + send test. Then Admins → add the project partner.
5. Netlify → Visitor access: make the site public. First add the responsible adult's details to `site/legal/`.
6. Add the partner: GitHub (Settings → Collaborators), Netlify team, Expo organisation, Drive folder.
7. Expo: make an organisation, run `npx eas init` in `mobile/` and `dairy/`, set up Firebase for Android push (`mobile/README.md`).
8. Drive folder with the firmware, APKs, installer, video, README as PDF and the demo guide.
9. If the apps go to stores: add the partner as an admin of the developer accounts.

## Invitations
| Service | Role planned for the partner | Status |
|---|---|---|
| GitHub | Collaborator (admin needs an organisation; personal repos only offer write access) | not sent |
| Netlify | highest role the plan allows | not sent |
| Admin portal | admin (second) | waits for email |
| Expo | admin | not made |
| Google Drive | editor | not made |

## Bench test before any field trial
1. SCD41 readings in a dry and a deliberately damp sack, side by side, for two weeks: then set the alarm limits.
2. Real battery current asleep and during a reading.
3. Pairing, sync and firmware update with real Android phones.
