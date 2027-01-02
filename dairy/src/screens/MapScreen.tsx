/* Village damp-feed map: Leaflet from our own website on OpenStreetMap, and the same numbers as a list.
   The server leaves out every area with too few farms; positions are rounded to about 5 km. */
import React, { useMemo, useState } from "react";
import { Linking, View } from "react-native";
import { WebView } from "react-native-webview";
import { Area, MapData, useLive } from "../api";
import { State } from "../Icon";
import { useT } from "../i18n";
import { Card, Choice, Counts, Page, T } from "../parts";
import { BASE, useC } from "../theme";
import { StateChip } from "../ui";

const stateOf = (a: Area): State => (a.red ? 3 : a.amber ? 2 : 1);
const SHAPE: Record<number, string> = {       // as in site/assets/icons.js
  1: '<circle cx="12" cy="12" r="11" fill="#2e7d32"/><path d="m7 12.5 3.4 3.4L17.2 9" fill="none" stroke="#fff" stroke-width="2.6"/>',
  2: '<path d="M12 1.5 23.3 21.5H.7z" fill="#f57f17"/><path d="M12 8.5v6M12 18v.2" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>',
  3: '<path d="M7.4 1h9.2L23 7.4v9.2L16.6 23H7.4L1 16.6V7.4z" fill="#c62828"/><path d="m8 8 8 8M16 8l-8 8" stroke="#fff" stroke-width="2.6"/>'
};
/* Names are written with textContent, and "<" cannot end the script, so a name can never become code. */
const page = (pts: { pos: [number, number]; name: string; state: number }[], dark: boolean) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="${BASE}/vendor/leaflet/leaflet.css"><style>html,body,#m{height:100%;margin:0}.leaflet-tooltip{font:600 16px sans-serif}${dark ? ".leaflet-tile-pane{filter:brightness(.75)}" : ""}</style>
<div id="m"></div><script src="${BASE}/vendor/leaflet/leaflet.js"></script><script>
var P=${JSON.stringify(pts).replace(/</g, "\\u003c")},S=${JSON.stringify(SHAPE).replace(/</g, "\\u003c")},m=L.map("m").setView([22.5,79],4);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:12,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(m);
P.forEach(function(p){var n=document.createElement("span");n.textContent=p.name;
L.marker(p.pos,{icon:L.divIcon({className:"",iconSize:[34,34],html:'<svg width="34" height="34" viewBox="0 0 24 24">'+S[p.state]+"</svg>"})}).addTo(m).bindTooltip(n,{permanent:P.length<12,direction:"bottom",offset:[0,16]})});
if(P.length)m.fitBounds(P.map(function(p){return p.pos}),{padding:[40,40],maxZoom:10});
</script>`;

export default function MapScreen() {
  const { t } = useT(), C = useC();
  const live = useLive<MapData>("/dairy/map"), d = live.data;
  const [tab, setTab] = useState<"areas" | "suppliers">("areas"), [open, setOpen] = useState("");
  const key = JSON.stringify((d?.areas || []).filter(a => a.pos).map(a => ({ pos: a.pos!, name: a.name, state: stateOf(a) as number })));
  const html = useMemo(() => page(JSON.parse(key), C.isDark), [key, C.isDark]);       // the map stays still when nothing changed
  const list = d?.[tab] || [];
  return (
    <Page title={t("map")} live={live}>
      {d && <>
        <T>{t("mapHelp", { n: d.min_farms })}</T>
        {key !== "[]" && <View style={{ height: 320, borderRadius: 10, overflow: "hidden", marginVertical: 12, borderWidth: 1, borderColor: C.line }}>
          <WebView source={{ html, baseUrl: BASE + "/" }} originWhitelist={["*"]} nestedScrollEnabled setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={r => { if (r.url === "about:blank" || r.url.startsWith(BASE + "/")) return true; if (r.url.startsWith("https://")) Linking.openURL(r.url).catch(() => {}); return false; }} />
        </View>}
        <Choice value={tab} onChange={setTab} options={[["areas", t("villages")], ["suppliers", t("suppliers")]]} />
        {!list.length && <T muted>{t("noMap")}</T>}
        {list.map(a => (
          <Card key={a.name} onPress={() => setOpen(open === a.name ? "" : a.name)}>
            <StateChip state={stateOf(a)} size={22} />
            <T b style={{ fontSize: 17, lineHeight: 25, marginTop: 4 }}>{a.name}</T>
            <T muted>{t("farmsN", { n: a.farms })}</T>
            <Counts list={[[3, a.red], [2, a.amber], [1, a.green]]} />
            {open === a.name && <View style={{ marginTop: 10 }}>{a.months.length ? [...a.months].reverse().map(m => (
              <View key={m.month} style={{ marginTop: 8 }}><T b>{m.month.split("-").reverse().join("/")}</T><Counts list={[[3, m.red], [2, m.amber]]} /></View>)) : <T muted>{t("noMonths")}</T>}</View>}
          </Card>))}
      </>}
    </Page>
  );
}
