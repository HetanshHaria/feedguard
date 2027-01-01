/* FeedGuard colours, as in site/assets/fg.css. The app follows the phone's light or dark setting.
   This file, Icon.tsx, i18n.tsx, ui.tsx, Video.tsx, Walkthrough.tsx and Update.tsx are the same in mobile/ and dairy/. */
import { useMemo } from "react";
import { useColorScheme } from "react-native";
import Constants from "expo-constants";

export const BASE: string = (Constants.expoConfig?.extra as any)?.base || "https://feedguard-khetlabs.netlify.app";
export const VERSION: string = Constants.expoConfig?.version || "1.0.0";

const LIGHT = {
  ink: "#182d42", text: "#33414f", muted: "#55626e", line: "#d3dad3", line2: "#e9ede7", bg: "#f7f8f4", card: "#ffffff",
  acc: "#182d42", btn: "#182d42", btnDown: "#0e1d2c", onBtn: "#ffffff", brand: "#135235", soft: "#e3eee7", warn: "#fff3d6", bad: "#c62828",
  state: { 0: "#1565c0", 1: "#2e7d32", 2: "#a84c00", 3: "#c62828", n: "#55626e" }, isDark: false
};
export type Palette = typeof LIGHT;
const DARK: Palette = {
  ink: "#f1f5f9", text: "#cbd5e1", muted: "#a3b1c2", line: "#2a394d", line2: "#1b2739", bg: "#0b1220", card: "#111827",
  acc: "#8fbce6", btn: "#8fbce6", btnDown: "#b3d3f0", onBtn: "#0b1220", brand: "#6cc271", soft: "#16283a", warn: "#33240c", bad: "#ff7b74",
  state: { 0: "#64a8ee", 1: "#6cc271", 2: "#ffb55c", 3: "#ff7b74", n: "#a3b1c2" }, isDark: true
};
export const useC = (): Palette => (useColorScheme() === "dark" ? DARK : LIGHT);
/** `const s = useStyles(make)` with `const make = (C: Palette) => StyleSheet.create({...})`. */
export function useStyles<T>(make: (c: Palette) => T): T { const c = useC(); return useMemo(() => make(c), [c, make]); }
