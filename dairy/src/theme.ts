/* FeedGuard colours from the green and white FeedGuard theme (brand.ts, same values as site/assets/fg-theme.css). The app follows the phone's light or dark setting.
   This file, Icon.tsx, i18n.tsx, ui.tsx, Video.tsx, Walkthrough.tsx and Update.tsx are the same in mobile/ and dairy/. */
import { useMemo } from "react";
import Constants from "expo-constants";
import { NEUTRAL, STATUS, BRAND } from "./brand";
export { TYPE, RADIUS, TOUCH } from "./brand";

export const BASE: string = (Constants.expoConfig?.extra as any)?.base || "https://feedguard-khetlabs.netlify.app";
export const VERSION: string = Constants.expoConfig?.version || "1.0.0";

const palette = (m: "light" | "dark") => {
  const n = NEUTRAL.light, st = STATUS.light, b = BRAND;
  return {
    ink: n.ink, text: n.text, muted: n.muted, line: n.line3, line2: n.line, bg: n.bg, card: n.card, soft2: n.line2,
    acc: b.acc, btn: b.acc, btnDown: b.accDown, onBtn: b.onAcc, brand: b.acc, soft: b.accSoft, warn: st.warnBg, bad: st.bad,
    state: { 0: st.info, 1: st.ok, 2: "#d97706", 3: st.bad, n: n.muted } as Record<string, string>,
    isDark: m === "dark"
  };
};
const LIGHT = palette("light");
export type Palette = typeof LIGHT;
const DARK: Palette = palette("dark");
export const useC = (): Palette => (LIGHT);
/** `const s = useStyles(make)` with `const make = (C: Palette) => StyleSheet.create({...})`. */
export function useStyles<T>(make: (c: Palette) => T): T { const c = useC(); return useMemo(() => make(c), [c, make]); }
