# FeedGuard Dairy: the app for dairy and co-operative field staff (Android + iPhone)

Expo SDK 52, React Native 0.76, fully native. Package `in.khetlabs.feedguard.dairy`, version 1.0.0. Read-only, apart from visit notes.

- **Sign in** with an emailed 6-digit code (role `dairy`). The session is in the phone's secure store.
- **Farms**: join with the farmer's 6-letter code (the whole shared link can be pasted too). Farms that need help come first.
- **Farm**: sacks with state, advice and last reading; call the farmer; visit notes; leave the farm.
- **Feed-safety log** of a farm or one sack: days, or what happened; 7, 30 or 90 days; share as PDF.
- **Map** of damp feed: villages and suppliers, as a map and a list. The server hides every name with fewer than 3 farms.
- **Settings**: language (13), name and dairy, walkthrough, setup video, sign out.

Every screen keeps its last answer, so it opens without internet and says how old the copy is. Signing out deletes the copies, and a farm that stops sharing is
deleted at the next contact. Open screens refresh every 60 seconds. No location, no microphone, no push.

Code: `src/App.tsx` (screens and tabs), `src/screens/`, `src/parts.tsx`, `src/api.ts`. `Icon.tsx`, `theme.ts`, `i18n.tsx`, `ui.tsx`, `Video.tsx`, `Walkthrough.tsx` and
`Update.tsx` are the same in `mobile/`: change both. API: `../docs/CONTRACT.md` → Dairy API.

## Build
The same three ways as the farmer app, explained in [`../mobile/README.md`](../mobile/README.md): GitHub Actions (builds both apps together), EAS, or Android Studio. Run the commands in `dairy/`:
```bash
cd dairy && npm install
npx eas-cli login && npx eas-cli init                   # once; this app has its own project id
export EAS_PROJECT_ID=<id> EXPO_OWNER=<Expo account or organisation>
npx eas-cli build -p android --profile preview          # APK for testers
npx eas-cli build -p android --profile production-apk   # APK for everyone
npx eas-cli build -p ios --profile production && npx eas-cli submit -p ios     # TestFlight; paid Apple Developer account
```
On your own computer: `npx expo prebuild --platform android --clean && cd android && ./gradlew assembleRelease`.
No Firebase is needed. Icons: `npm run icons`. Updates and version numbers: see `../mobile/README.md`.

## Honest status
Sign-in, joining, farms, visit notes, log, map data, languages and the offline copy were clicked through in a browser build against the local test server.
**Not yet tested on a real phone:** the PDF share sheet, map tiles, the video, the secure store, and the iPhone build.
The translations were written without a native speaker's check.
