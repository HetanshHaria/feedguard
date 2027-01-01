/* The 13 languages of docs/CONTRACT.md. src/locales/en.ts is the master table: every other one is typed
   `Dict`, so a missing or extra key fails `npm run typecheck`. Urdu text runs right to left (`dir`). */
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { I18nManager, NativeModules, Platform, TextStyle } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import en, { Dict, Key } from "./locales/en";
import hi from "./locales/hi";
import bn from "./locales/bn";
import mr from "./locales/mr";
import te from "./locales/te";
import ta from "./locales/ta";
import gu from "./locales/gu";
import ur from "./locales/ur";
import kn from "./locales/kn";
import or from "./locales/or";
import ml from "./locales/ml";
import pa from "./locales/pa";
import asm from "./locales/as";

const TABLES = { en, hi, bn, mr, te, ta, gu, ur, kn, or, ml, pa, as: asm } satisfies Record<string, Dict>;
export type { Key };
export type Lang = keyof typeof TABLES;
type Vars = Record<string, string | number>;
export const LANGS: [Lang, string][] = [["en", "English"], ["hi", "हिन्दी"], ["bn", "বাংলা"], ["mr", "मराठी"], ["te", "తెలుగు"], ["ta", "தமிழ்"],
  ["gu", "ગુજરાતી"], ["ur", "اردو"], ["kn", "ಕನ್ನಡ"], ["or", "ଓଡ଼ିଆ"], ["ml", "മലയാളം"], ["pa", "ਪੰਜਾਬੀ"], ["as", "অসমীয়া"]];
export const isLang = (x: unknown): x is Lang => typeof x === "string" && Object.prototype.hasOwnProperty.call(TABLES, x);

export function tr(lang: Lang, k: Key, v?: Vars) {
  let s = TABLES[lang][k] || en[k];
  if (v) for (const [a, b] of Object.entries(v)) s = s.split(`{${a}}`).join(String(b));
  return s;
}

/** The phone's language if it is one of ours, else English. */
function phoneLang(): Lang {
  const tags: string[] = [];
  try {
    if (Platform.OS === "ios") tags.push(...(NativeModules.SettingsManager?.settings?.AppleLanguages || []));
    else tags.push((I18nManager as any).getConstants?.().localeIdentifier || "");
  } catch {}
  try { tags.push(Intl.DateTimeFormat().resolvedOptions().locale); } catch {}
  for (const t of tags) { const c = String(t).toLowerCase().split(/[-_]/)[0]; if (isLang(c)) return c; }
  return "en";
}

const KEY = "fg-lang", RTL: TextStyle = { writingDirection: "rtl", textAlign: "right" }, LTR: TextStyle = {};
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (k: Key, v?: Vars) => string; dir: TextStyle };
const I18n = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (k, v) => tr("en", k, v), dir: LTR });
export const useT = () => useContext(I18n);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setL] = useState<Lang | null>(null);
  useEffect(() => { AsyncStorage.getItem(KEY).catch(() => null).then(v => setL(isLang(v) ? v : phoneLang())); }, []);
  const value = useMemo<Ctx | null>(() => lang && {
    lang, dir: lang === "ur" ? RTL : LTR, t: (k, v) => tr(lang, k, v),
    setLang: l => { setL(l); AsyncStorage.setItem(KEY, l).catch(() => {}); }
  }, [lang]);
  return value && <I18n.Provider value={value}>{children}</I18n.Provider>;
}
