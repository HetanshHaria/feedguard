/* Phone alerts through Expo push. The server sends them to the channel "alerts" with data.sack = the sack's id. */
import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { BASE, VERSION } from "./theme";

const PROJECT: string | undefined = (Constants.expoConfig?.extra as any)?.eas?.projectId;
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }) });

const api = (session: string, body: object) => fetch(BASE + "/api/push", {
  method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + session, "x-fg-client": `${Platform.OS}/${VERSION}` }, body: JSON.stringify(body)
}).then(r => { if (!r.ok) throw new Error("push " + r.status); });

async function drop() {
  const [session, token] = await Promise.all([SecureStore.getItemAsync("session"), SecureStore.getItemAsync("push")]);
  if (session && token) await api(session, { token, platform: Platform.OS, remove: true }).catch(() => {});
  await Promise.all([SecureStore.deleteItemAsync("session"), SecureStore.deleteItemAsync("push")]);
}
async function add(session: string, channelName: string) {
  if (await SecureStore.getItemAsync("session") !== session) { await drop(); await SecureStore.setItemAsync("session", session); }
  if (!PROJECT) return;                                         // built without an Expo project: no push, alerts still come by email
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("alerts", {   // must exist before Android 13 asks
    name: channelName, importance: Notifications.AndroidImportance.MAX, sound: "default", vibrationPattern: [0, 400, 200, 400], lightColor: "#E19319" });
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
  if (!p.granted) return;
  const token = (await Notifications.getExpoPushTokenAsync({ projectId: PROJECT })).data;
  await api(session, { token, platform: Platform.OS });
  await SecureStore.setItemAsync("push", token);
}

/* One at a time, so a quick sign-out and sign-in cannot overtake each other. */
let queue: Promise<unknown> = Promise.resolve();
const next = (f: () => Promise<void>) => (queue = queue.then(f).catch(e => console.log("push:", e?.message || e)));
let current = "";
export const signedIn = (session: string, channelName: string) => { if (session === current) return; current = session; return next(() => add(session, channelName).catch(e => { current = ""; throw e; })); };   // a failed try runs again at the next page load
export const signedOut = () => { current = ""; return next(drop); };
