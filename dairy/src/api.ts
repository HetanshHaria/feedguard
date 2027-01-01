/* The dairy API (docs/CONTRACT.md). The session is in the secure store; the last answer of every screen is kept for use without internet. */
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import { State } from "./Icon";
import { Key, Lang } from "./i18n";
import { BASE, VERSION } from "./theme";

export type Farm = { code: string; farm: string; farmer: string; phone: string; village: string; counts: { learning: number; green: number; amber: number; red: number }; offline: number; updated: number | null };
export type Sack = { id: string; name: string; feed: string; supplier: string; batch: string; opened: string; place: string; state: State;
  last: [number, number | null, number | null, number | null, ...unknown[]] | null; device: { name: string; online: boolean; last_seen: number | null; offline_since: number | null } | null };
export type Visit = { id: string; t: number; by: string; text: string; sack_name: string };
export type FarmPage = { farm: Farm & { sacks: Sack[] }; visits: Visit[] };
export type Event = { t: number; kind: string; state?: State; name?: string; text?: string; reason?: string };
export type Log = { log: { sacks: (Sack & { days: { day: string; co2_max: number; rh_max: number; t_max: number; state: State }[]; timeline: Event[] })[] } };
export type Area = { name: string; farms: number; green: number; amber: number; red: number; months: { month: string; amber: number; red: number }[]; pos?: [number, number] | null };
export type MapData = { areas: Area[]; suppliers: Area[]; min_farms: number };
export type Account = { email: string; name: string; org: string };

export class ApiError extends Error { constructor(public status: number) { super("HTTP " + status); } }
const CACHE = "fgd.c.";
let session: string | null = null, onEnd = () => {};
export const whenSignedOut = (f: () => void) => { onEnd = f; };
export async function restore() { try { session = await SecureStore.getItemAsync("session"); } catch {} return !!session; }
async function forget() {
  session = null;
  await SecureStore.deleteItemAsync("session").catch(() => {});
  await AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter(k => k.startsWith(CACHE)));
}
const head = () => ({ "x-fg-client": `dairy-${Platform.OS}/${VERSION}`, ...(session ? { authorization: "Bearer " + session } : {}) });

export async function api<T = unknown>(path: string, body?: object): Promise<T> {
  let r: Response;
  try { r = await fetch(BASE + "/api" + path, { method: body ? "POST" : "GET", headers: { ...head(), ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body) }); }
  catch { throw new ApiError(0); }
  if (r.status === 401 && session) { await forget(); onEnd(); }
  if (!r.ok) throw new ApiError(r.status);
  return r.json();
}
/** The sentence for an error, in the user's language. `own` holds the meaning of a status on this screen. */
export function errKey(e: unknown, own: Record<number, Key> = {}): Key {
  const s = e instanceof ApiError ? e.status : -1;
  return own[s] || ({ 0: "noNet", 401: "signAgain", 429: "tooMany" } as Record<number, Key>)[s] || "err";
}

export const requestCode = (email: string) => api<{ isNew: boolean }>("/auth/request", { email });
export async function verify(email: string, code: string, lang: Lang, profile?: { name: string; org: string }) {
  const r = await api<{ session: string }>("/auth/verify", { email, code, lang, role: "dairy", client: `dairy-${Platform.OS}/${VERSION}`, profile });
  await SecureStore.setItemAsync("session", r.session); session = r.session;
}
export async function signOut() { await api("/signout", {}).catch(() => {}); await forget(); onEnd(); }

/** A screen's data: the saved copy at once, then fresh every 60 s while the app is open. `at` = when the copy was made. */
export function useLive<T>(path: string) {
  const [d, setD] = useState<{ path: string; data: T; at: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const cur = useRef(path); cur.current = path;
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const data = await api<T>(path), at = Date.now();
      AsyncStorage.setItem(CACHE + path, JSON.stringify({ path, data, at })).catch(() => {});
      if (cur.current === path) { setD({ path, data, at }); setError(null); }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) { AsyncStorage.removeItem(CACHE + path).catch(() => {}); if (cur.current === path) setD(null); }   // no longer shared
      if (cur.current === path) setError(e);
    }
    if (cur.current === path) setBusy(false);
  }, [path]);
  useEffect(() => {
    setError(null);
    AsyncStorage.getItem(CACHE + path).then(v => { if (v && cur.current === path) setD(x => (x?.path === path ? x : JSON.parse(v))); }).catch(() => {});
    load();
    const timer = setInterval(() => { if (AppState.currentState === "active") load(); }, 60000);
    const sub = AppState.addEventListener("change", s => { if (s === "active") load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [path, load]);
  const now = d?.path === path ? d : null;      // never show one farm's data under another's name
  return { data: now?.data ?? null, at: now?.at ?? 0, error, busy, reload: load };
}

export async function sharePdf(path: string, name: string) {
  const file = FileSystem.cacheDirectory + "feedguard-log-" + (name.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "") || "farm") + ".pdf";
  const r = await FileSystem.downloadAsync(BASE + "/api" + path, file, { headers: head() }).catch(() => { throw new ApiError(0); });
  if (r.status !== 200) throw new ApiError(r.status);
  await Sharing.shareAsync(r.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
}

/** Server times come in seconds or milliseconds. 31/12/2026, 09:05 */
export function when(t: number | null | undefined, time = true) {
  if (!t) return "–";
  const d = new Date(t < 1e12 ? t * 1000 : t), z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getDate())}/${z(d.getMonth() + 1)}/${d.getFullYear()}` + (time ? `, ${z(d.getHours())}:${z(d.getMinutes())}` : "");
}
export const dayText = (iso: string) => iso.split("-").reverse().join("/");
