/* English: the master table. Every other language must have exactly these keys (TypeScript checks it).
   Keep {placeholders}, FeedGuard, Wi-Fi, Bluetooth, CO₂ and APK as they are. */
const en = {
  skip: "Skip", back: "Back", next: "Next", start: "Start", close: "Close", cancel: "Cancel", tryAgain: "Try again",
  language: "Language", chooseLang: "Choose your language",
  s0: "Learning", s1: "Fine", s2: "Use first", s3: "Do not feed", sn: "No probe",
  w1t: "A mould alarm inside the feed sack", w1b: "FeedGuard warns you early when feed starts to spoil. It is an early warning, not an aflatoxin test.",
  w2t: "Add your probe", w2b: "Hold the probe's button for 2 seconds. Then add it in the app, with the phone close by.",
  w3t: "Push it into the sack", w3b: "Push the probe deep into the feed and close the sack. It takes about 24 hours to learn the sack.",
  w4t: "Look at the colour", w4b: "Green: this sack is fine. Amber: use it first. Red: do not feed it to animals.",
  w5t: "Get the alert on your phone", w5b: "Allow notifications when the phone asks. No Wi-Fi at the farm? Press the probe's button and sync with Bluetooth.",
  watchVideo: "Watch the setup video", videoTitle: "How to set up a probe", videoErr: "The video did not play. Check the internet.", openBrowser: "Open in the browser",
  videoSteps: "1. Charge the probe.\n2. Hold its button for 2 seconds.\n3. Add it in the app.\n4. Push it into the sack.\n5. Wait 24 hours while it learns.",
  offlineT: "No internet", offlineB: "The probe keeps watching your sack and sounds its own alarm. Check the internet and try again.", howTo: "How to use FeedGuard",
  channel: "Sack alerts", fileErr: "The file could not be saved. Try again.",
  btPerm: "Allow Bluetooth for FeedGuard in the phone's settings.", btOff: "Turn Bluetooth on and try again.",
  noProbe: "No probe found. Press the probe's button, keep the phone close and try again.", pickProbe: "Which probe?", pickHelp: "Choose the probe next to you.",
  notConnected: "The probe is not connected.",
  updT: "New version {v}. Tap to get it.", updNeedT: "Please update the app", updNeedB: "This version is too old to work safely. Install the new version to go on.", updBtn: "Get the new version"
};
export type Key = keyof typeof en;
export type Dict = Record<Key, string>;
export default en as Dict;
