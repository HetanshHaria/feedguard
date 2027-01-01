# FeedGuard: the farmer's phone app (Android + iPhone)

Expo SDK 52, React Native 0.76. Package `in.khetlabs.feedguard`, version 1.0.0. Dairy staff use the separate app in [`../dairy`](../dairy/README.md).

The screens are the web app `https://feedguard-khetlabs.netlify.app/app/` in a WebView, so they change with every website deploy. Native parts:

| Part | File |
|---|---|
| First-run walkthrough (5 steps), setup video, language picker (13 languages) | `src/Walkthrough.tsx`, `src/Video.tsx`, `src/ui.tsx`, `src/locales/` |
| Bluetooth to the probe (pairing, sync, firmware) | `src/ble.ts` |
| Phone alerts; a tapped alert opens its sack | `src/push.ts` |
| New version notice and minimum version (admin portal → app releases) | `src/Update.tsx` |
| Offline screen, saving PDF/CSV through the share sheet | `src/App.tsx` |

`Icon.tsx`, `theme.ts`, `i18n.tsx`, `ui.tsx`, `Video.tsx`, `Walkthrough.tsx` and `Update.tsx` are the same in `mobile/` and `dairy/`: change both.
`src/locales/en.ts` is the master text; a missing key in another language fails `npm run typecheck`.

## Messages between the page and the app
Before the page loads: `window.__fgNativeInfo = {platform, version, apiBase:""}`, and localStorage `fg-lang` is set.
Page → app with `ReactNativeWebView.postMessage(JSON.stringify(…))`, accepted only from our own website:

| Message | What the app does |
|---|---|
| `{type:"ble", id, op, …}` | the protocol in `site/app/ble.js`; answers through `window.__fgNative` |
| `{type:"session", session}` | asks for notifications and registers the phone with `POST /api/push` |
| `{type:"signout"}` | takes the phone off the alert list, then sends `{event:"signedout"}`. Needs the session to be still valid, so send it **before** `POST /api/signout` |
| `{type:"download", name, base64, mime}` | saves the file and opens the share sheet |
| `{type:"walkthrough"}`, `{type:"video"}`, `{type:"update", info}` | opens them |

Location is never used. Android 11 and older ask for it once, because those versions cannot scan for Bluetooth without it.

## Icons
`python3 make-icons.py` makes all icons of both apps from `site/assets`. Run it again when the logo changes, then build again.

## Android APK, way 1: GitHub (nothing to install)
Push to `main`, or GitHub → Actions → **Android apps** → Run workflow. It builds both apps and adds `FeedGuard-<version>.apk` and
`FeedGuard-Dairy-<version>.apk`, with `.sha256` files, to the release `v<version>`. A version that is already published is skipped: raise the version first.
Then enter the APK links and checksums in the admin portal under app releases.

## Android APK, way 2: EAS (Expo's servers)
```bash
cd mobile && npm install
npx eas-cli login
npx eas-cli init                      # once; prints the project id
export EAS_PROJECT_ID=<id> EXPO_OWNER=<Expo account or organisation>   # add both on expo.dev → project → Environment variables too
npx eas-cli build -p android --profile preview          # APK on the "preview" update channel, for testers
npx eas-cli build -p android --profile production-apk   # APK on the "production" update channel
npx eas-cli build -p android --profile production       # .aab for Google Play
```

## Android APK, way 3: your own computer
Android Studio with SDK 35 and JDK 17:
```bash
cd mobile && npm install
npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease     # app/build/outputs/apk/release/app-release.apk
```
Or open `android/` in Android Studio. That folder is generated: never edit or commit it, change `app.config.ts`.

**Signing:** ways 1 and 3 sign with React Native's public debug key, EAS with its own key. A phone cannot update from one to the other without removing
the app first, so choose one way for real users. Anyone can sign with the debug key, so use EAS before giving the app to many people.

## Phone alerts
They need an Expo project id, and on Android also Firebase. Without them the app works and skips alerts quietly; alert emails still come.
1. [console.firebase.google.com](https://console.firebase.google.com) → new project → add an Android app with package `in.khetlabs.feedguard` → download `google-services.json`.
2. Firebase → Project settings → Service accounts → Generate new private key. Upload that key on expo.dev → project → Credentials → Android → FCM V1. Never put it in the repo.
3. EAS builds: add `google-services.json` as a **file** environment variable `GOOGLE_SERVICES_JSON`. Local builds: put it in `mobile/` (git ignores it).
   GitHub builds: paste its text as the repository secret `GOOGLE_SERVICES_JSON`, and add the variables `EAS_PROJECT_ID`, `EAS_PROJECT_ID_DAIRY` and `EXPO_OWNER`.
4. iPhone: EAS makes the push key by itself during the first build. Alerts do not work in a simulator.

## iPhone and TestFlight
Needs a paid Apple Developer account. No Mac needed with EAS:
```bash
npx eas-cli build -p ios --profile production     # sign in to Apple when asked; EAS makes the certificates
npx eas-cli submit -p ios                         # sends it to App Store Connect
```
App Store Connect → the app → TestFlight → add testers. They install Apple's TestFlight app and open the invitation.
With a Mac: `npx expo prebuild --platform ios --clean`, open `ios/FeedGuard.xcworkspace`, choose your team, Product → Archive.
Without an Apple account, iPhone users open the web app in Safari → Share → Add to Home Screen (no Bluetooth).

## Updates
- JavaScript or text only, same version: `npm run update -- "what changed"` (phones use it at the next start).
- Plugins, permissions, icons: raise `version` in `package.json`, and `versionCode` and `buildNumber` in `app.config.ts`, then build again.

## Honest status
Typecheck, Android bundle and native project generation pass. **Not yet tested on a real phone:** Bluetooth with a real probe, push alerts, the share sheet, the video, and the iPhone build.
Check first: pair a probe; update its firmware over Bluetooth; get a red alert with the app closed and tap it; sign out and check that alerts stop; save the PDF log; switch to airplane mode.
The translations were written without a native speaker's check. Ask one to read each language before a field trial.
