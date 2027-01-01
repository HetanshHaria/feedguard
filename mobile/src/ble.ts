/* Native Bluetooth for the web app inside the WebView: the small protocol of site/app/ble.js (NativeTransport):
   connect / subscribe / read / write / disconnect, with notifications pushed back to the page.
   UUIDs match firmware/FeedGuard/FeedGuard.ino. */
import { BleManager, Device, State, Subscription } from "react-native-ble-plx";
import { Alert, PermissionsAndroid, Platform } from "react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Buffer } from "buffer";
import { Key } from "./i18n";

const uuid = (n: number) => `5ac4000${n}-fe3d-4a7e-8b1c-60a2d0c0fee1`;
const SVC = uuid(1);
const CH: Record<string, string> = { info: uuid(2), cmd: uuid(3), resp: uuid(4), otac: uuid(5), otad: uuid(6) };
const SCAN_MS = 10000, SETTLE_MS = 1500;       // stop soon after the first probe answers

let manager: BleManager | null = null;
let device: Device | null = null;
let subs: Subscription[] = [];
type T = (k: Key) => string;

async function permissions(t: T) {
  if (Platform.OS !== "android") return;
  const P = PermissionsAndroid.PERMISSIONS;
  const need = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION];   // before Android 12, scanning needs location
  const r = await PermissionsAndroid.requestMultiple(need);
  if (need.some(p => r[p] !== "granted")) throw new Error(t("btPerm"));
}
/* iPhones report "Unknown" for a moment after the start. */
const ready = (m: BleManager) => new Promise<State>(res => {
  const done = (s: State) => { clearTimeout(timer); sub.remove(); res(s); };
  const timer = setTimeout(() => done(State.Unknown), 4000);
  const sub = m.onStateChange(s => { if (s !== State.Unknown && s !== State.Resetting) setTimeout(() => done(s), 0); }, true);
});
const isProbe = (d: Device) => !!d.serviceUUIDs?.some(u => u.toLowerCase() === SVC) || (d.localName || d.name || "").startsWith("FeedGuard");

const scan = (m: BleManager) => new Promise<Device[]>((res, rej) => {
  const found = new Map<string, Device>();
  const stop = () => { clearTimeout(timer); m.stopDeviceScan(); res([...found.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999))); };
  let timer = setTimeout(stop, SCAN_MS);
  m.startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
    if (err) { clearTimeout(timer); m.stopDeviceScan(); rej(err); return; }
    if (!d || !isProbe(d)) return;
    if (!found.size) { clearTimeout(timer); timer = setTimeout(stop, SETTLE_MS); }
    found.set(d.id, d);
  });
});
/* Android alerts hold at most three buttons: the two nearest probes and Cancel. */
function pick(found: Device[], t: T): Promise<Device | null> {
  if (found.length === 1) return Promise.resolve(found[0]);
  return new Promise(res => Alert.alert(t("pickProbe"), t("pickHelp"),
    [{ text: t("cancel"), style: "cancel", onPress: () => res(null) }, ...found.slice(0, 2).map(d => ({ text: d.localName || d.name || d.id, onPress: () => res(d) }))]));
}

function release() { subs.forEach(s => s.remove()); subs = []; device = null; deactivateKeepAwake("ble").catch(() => {}); }

export async function handle(op: string, msg: any, push: (m: any) => void, t: T): Promise<any> {
  if (op === "connect") {
    await permissions(t);
    manager ||= new BleManager();
    if (await ready(manager) !== State.PoweredOn) throw new Error(t("btOff"));
    if (device) { const old = device; release(); await old.cancelConnection().catch(() => {}); }
    const chosen = await scan(manager).then(f => { if (!f.length) throw new Error(t("noProbe")); return pick(f, t); });
    if (!chosen) throw new Error(t("cancel"));
    const d = await chosen.connect({ requestMTU: 517, timeout: 15000 });
    await d.discoverAllServicesAndCharacteristics();
    device = d;
    d.onDisconnected(() => { if (device === d) { release(); push({ event: "disconnected" }); } });
    activateKeepAwakeAsync("ble").catch(() => {});       // a firmware update takes a few minutes
    return d.localName || d.name || "FeedGuard";
  }
  if (op === "disconnect") { const old = device; release(); await old?.cancelConnection().catch(() => {}); return true; }
  if (!device) throw new Error(t("notConnected"));
  const ch = CH[msg.key]; if (!ch) throw new Error("Unknown characteristic");
  if (op === "subscribe") {
    subs.push(device.monitorCharacteristicForService(SVC, ch, (err, c) => {
      if (!err && c?.value) push({ event: "notify", key: msg.key, data: Buffer.from(c.value, "base64").toString("utf8") });
    }));
    return true;
  }
  if (op === "read") return Buffer.from((await device.readCharacteristicForService(SVC, ch)).value || "", "base64").toString("utf8");
  if (op === "write") {
    if (msg.noResponse) await device.writeCharacteristicWithoutResponseForService(SVC, ch, msg.data);
    else await device.writeCharacteristicWithResponseForService(SVC, ch, msg.data);
    return true;
  }
  throw new Error("Unknown Bluetooth operation");
}
