import type { ExpoConfig } from "expo/config";
import { version } from "./package.json";

/* FeedGuard Dairy, for dairy and co-operative field staff: joined farms, their sacks and logs, the village map and visit notes.
   `version` comes from package.json; runtimeVersion follows it, so an EAS Update only reaches builds of the same version.
   Native changes need a new version, a higher versionCode and a new build. EAS_PROJECT_ID and EXPO_OWNER come from the environment. */
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || "";
const BASE = process.env.FEEDGUARD_URL || "https://feedguard-khetlabs.netlify.app";

const config: ExpoConfig = {
  name: "FeedGuard Dairy",
  slug: "feedguard-dairy",
  owner: process.env.EXPO_OWNER || undefined,
  version,
  scheme: "feedguarddairy",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#f7f8f4",
  splash: { image: "./assets/splash.png", resizeMode: "contain", backgroundColor: "#f7f8f4" },
  runtimeVersion: { policy: "appVersion" },
  updates: EAS_PROJECT_ID ? {
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`, checkAutomatically: "ON_LOAD", fallbackToCacheTimeout: 0,
    ...(process.env.EAS_BUILD ? {} : { requestHeaders: { "expo-channel-name": "production" } })     // EAS sets the channel from eas.json; other builds need it here
  } : { enabled: false },
  extra: { base: BASE, eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined },
  ios: {
    bundleIdentifier: "in.khetlabs.feedguard.dairy",
    buildNumber: "1",
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false }
  },
  android: {
    package: "in.khetlabs.feedguard.dairy",
    versionCode: 1,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundImage: "./assets/adaptive-icon-bg.png" },
    permissions: [],          // only the internet, which every app gets
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW", "android.permission.VIBRATE"]
  },
  plugins: [
    ["expo-secure-store", { configureAndroidBackup: true, faceIDPermission: false }],
    ["expo-video", { supportsBackgroundPlayback: false, supportsPictureInPicture: false }]
  ]
};
export default config;
