import type { ExpoConfig } from "expo/config";
import { existsSync } from "fs";
import { version } from "./package.json";

/* FeedGuard, the farmer's app: the web app https://feedguard-khetlabs.netlify.app/app/ plus native Bluetooth and alerts.
   `version` comes from package.json; runtimeVersion follows it, so an EAS Update only reaches builds of the same version.
   Native changes (plugins, permissions, icons) need a new version, a higher versionCode and a new build.
   From the environment: EAS_PROJECT_ID and EXPO_OWNER (updates and push), GOOGLE_SERVICES_JSON (path; Android push). See README.md. */
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID || "";
const BASE = process.env.FEEDGUARD_URL || "https://feedguard-khetlabs.netlify.app";
const GOOGLE = process.env.GOOGLE_SERVICES_JSON || "./google-services.json";
const BLUETOOTH = "FeedGuard uses Bluetooth to add your probe, read it and update it.";

const config: ExpoConfig = {
  name: "FeedGuard",
  slug: "feedguard",
  owner: process.env.EXPO_OWNER || undefined,
  version,
  scheme: "feedguard",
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
    bundleIdentifier: "in.khetlabs.feedguard",
    buildNumber: "1",
    supportsTablet: true,
    infoPlist: { ITSAppUsesNonExemptEncryption: false }
  },
  android: {
    package: "in.khetlabs.feedguard",
    versionCode: 2,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-icon.png", backgroundImage: "./assets/adaptive-icon-bg.png" },
    googleServicesFile: existsSync(GOOGLE) ? GOOGLE : undefined,
    permissions: ["android.permission.BLUETOOTH_CONNECT", "android.permission.POST_NOTIFICATIONS"],   // BLUETOOTH_SCAN comes from the plugin below
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"]
  },
  plugins: [
    // neverForLocation: location is asked for only up to Android 11, where Bluetooth scanning cannot work without it
    ["react-native-ble-plx", { isBackgroundEnabled: false, neverForLocation: true, bluetoothAlwaysPermission: BLUETOOTH }],
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#135235", defaultChannel: "alerts" }],
    ["expo-secure-store", { configureAndroidBackup: true, faceIDPermission: false }],
    ["expo-video", { supportsBackgroundPlayback: false, supportsPictureInPicture: false }]
  ]
};
export default config;
