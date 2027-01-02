/* FeedGuard colours from the green and white FeedGuard theme (brand.ts, same values as site/assets/fg-theme.css).
   Light and dark: "auto" follows the phone's setting (the default); Settings can fix light or dark.
   This file, Icon.tsx, i18n.tsx, ui.tsx, Video.tsx, Walkthrough.tsx and Update.tsx are the same in mobile/ and dairy/. */
import { useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { NEUTRAL, STATUS, BRAND, BRAND_DARK } from "./brand";
export { TYPE, RADIUS, TOUCH } from "./brand";

export const BASE: string = (Constants.expoConfig?.extra as any)?.base || "https://feedguard-khetlabs.netlify.app";
export const VERSION: string = Constants.expoConfig?.version || "1.0.0";

const palette = (m: "light" | "dark") => {
  const n = NEUTRAL[m], st = STATUS[m], b = m === "dark" ? BRAND_DARK : BRAND;
  return {
    ink: n.ink, text: n.text, muted: n.muted, line: n.line3, line2: n.line, bg: n.bg, card: n.card, soft2: n.line2,
    acc: b.acc, btn: b.acc, btnDown: b.accDown, onBtn: b.onAcc, brand: b.acc, soft: b.accSoft, warn: st.warnBg, bad: st.bad,
    state: { 0: st.info, 1: st.ok, 2: m === "dark" ? "#fbbf24" : "#d97706", 3: st.bad, n: n.muted } as Record<string, string>,
    isDark: m === "dark"
  };
};
const LIGHT = palette("light");
export type Palette = typeof LIGHT;
const DARK: Palette = palette("dark");

/* The chosen mode, kept on the phone ("fg-theme", the same name the web pages use). */
export type ThemeMode = "auto" | "light" | "dark";
const KEY = "fg-theme", subs = new Set<() => void>();
let mode: ThemeMode = "auto";
const isMode = (v: unknown): v is ThemeMode => v === "auto" || v === "light" || v === "dark";
AsyncStorage.getItem(KEY).then(v => { if (isMode(v) && v !== mode) { mode = v; subs.forEach(f => f()); } }).catch(() => {});
export function setThemeMode(m: ThemeMode) {
  if (!isMode(m) || m === mode) return;
  mode = m; AsyncStorage.setItem(KEY, m).catch(() => {}); subs.forEach(f => f());
}
export const nextThemeMode = (m: ThemeMode): ThemeMode => (m === "auto" ? "light" : m === "light" ? "dark" : "auto");
export function useThemeMode(): ThemeMode {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump(x => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return mode;
}
/** "light" or "dark" after applying auto. */
export function useScheme(): "light" | "dark" {
  const sys = useColorScheme(), m = useThemeMode();
  return m === "auto" ? (sys === "dark" ? "dark" : "light") : m;
}
export const useC = (): Palette => (useScheme() === "dark" ? DARK : LIGHT);
/** `const s = useStyles(make)` with `const make = (C: Palette) => StyleSheet.create({...})`. */
export function useStyles<T>(make: (c: Palette) => T): T { const c = useC(); return useMemo(() => make(c), [c, make]); }
