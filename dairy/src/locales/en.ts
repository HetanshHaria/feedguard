/* English: the master table. Every other language must have exactly these keys (TypeScript checks it).
   Keep {placeholders}, FeedGuard, Wi-Fi, Bluetooth, CO₂ and APK as they are. */
const en = {
  skip: "Skip", back: "Back", next: "Next", start: "Start", close: "Close", cancel: "Cancel", tryAgain: "Try again", save: "Save", saved: "Saved",
  language: "Language", chooseLang: "Choose your language",
  s0: "Learning", s1: "Fine", s2: "Use first", s3: "Do not feed", sn: "No probe",
  a0: "The probe is learning this sack. It takes about 24 hours.", a1: "This sack is fine.",
  a2: "Feed this sack first, within 2–3 days, or spread it in the sun to dry.", a3: "Do not feed this to animals. Keep it away from the other sacks.", an: "There is no probe in this sack.",
  w1t: "See which farms need help", w1b: "FeedGuard probes watch cattle-feed sacks for early signs of mould. It is an early warning, not an aflatoxin test.",
  w2t: "Sign in with your email", w2b: "We send you a code of 6 digits. There is no password.",
  w3t: "Join a farm", w3b: "Ask the farmer for the 6-letter code from the FeedGuard app. You can only look. The farmer can stop sharing at any time.",
  w4t: "Look at the colour", w4b: "Farms that need help come first. Open a farm to see its sacks and its feed-safety log.",
  w5t: "Write a visit note", w5b: "The farmer gets your note in the app. You can also share the log as a PDF and see damp areas on the map.",
  watchVideo: "Watch the setup video", videoTitle: "How to set up a probe", videoErr: "The video did not play. Check the internet.", openBrowser: "Open in the browser",
  screenColours: "Screen colours", themeAuto: "Auto", themeLight: "Light", themeDark: "Dark",
  videoSteps: "1. Charge the probe.\n2. Hold its button for 2 seconds.\n3. Add it in the app.\n4. Push it into the sack.\n5. Wait 24 hours while it learns.",
  signT: "Sign in", email: "Your email", sendCode: "Send me the code", badEmail: "Check the email address.", codeSent: "We sent a code to {email}. Look in spam too.", code6: "6-digit code",
  yourName: "Your name", yourDairy: "Your dairy or co-operative", otherEmail: "Use another email", codeWrong: "That code is not right. Check the newest email.",
  noNet: "No internet. Check it and try again.", err: "Something went wrong. Try again.", tooMany: "Too many tries. Wait 10 minutes.", signAgain: "Please sign in again.",
  farms: "Farms", map: "Map", settings: "Settings", joinFarm: "Join a farm", joinHelp: "Type the 6-letter code the farmer gave you.", join: "Join", codeBad: "That code is not valid. Ask the farmer for a new one.",
  noFarms: "No farms yet", updated: "Updated {t}", oldCopy: "No internet. This is the saved copy from {t}.", probesOff: "Probes offline: {n}",
  call: "Call the farmer", sacks: "Sacks", noSacks: "No open sacks at this farm.", farmGone: "This farm is no longer shared with you.",
  visits: "Visit notes", noVisits: "No visit notes yet.", addVisit: "Write a visit note", visitPh: "What did you see or advise?", aboutWhat: "About", wholeFarm: "Whole farm", send: "Send", noteSent: "Note sent to the farmer.",
  leave: "Leave this farm", leaveQ: "You will no longer see this farm. To come back you need the farmer's code.",
  feed: "Feed", supplier: "Supplier", batch: "Batch", opened: "Opened", place: "Place", humidity: "Humidity", temp: "Temperature", reading: "Last reading", probeOff: "Probe offline since {t}",
  f_pellets: "Cattle-feed pellets", f_cottonseed_cake: "Cottonseed cake", f_maize: "Maize", f_groundnut_cake: "Groundnut cake", f_mixed: "Mixed feed", f_chaff: "Chaff", f_other: "Other feed",
  log: "Feed-safety log", byDay: "Days", timeline: "What happened", lastDays: "{n} days", sharePdf: "Share as PDF", noLog: "Nothing in the log for these days.", highest: "Highest that day",
  note: "FeedGuard is an early warning from CO₂, humidity and temperature. It does not measure aflatoxin. Only a lab test does.",
  k_created: "Sack added", k_probe: "Probe put in the sack", k_state: "Now: {s}", k_alert: "Alert sent to the farmer", k_used: "Used up", k_dried: "Dried in the sun", k_discarded: "Thrown away", k_moved: "Sack moved", k_note: "Farmer's note", k_visit: "Dairy visit",
  mapHelp: "Sacks going damp, by village and by supplier. A name shows only when at least {n} farms agree to share.", villages: "Villages", suppliers: "Feed suppliers", farmsN: "Farms: {n}", noMap: "Nothing to show yet. Not enough farms share their results.", noMonths: "No amber or red sacks in the past months.",
  signOut: "Sign out", signOutQ: "Do you want to sign out on this phone?", howTo: "How to use this app", version: "Version {v}",
  updT: "New version {v}. Tap to get it.", updNeedT: "Please update the app", updNeedB: "This version is too old to work safely. Install the new version to go on.", updBtn: "Get the new version"
};
export type Key = keyof typeof en;
export type Dict = Record<Key, string>;
export default en as Dict;
