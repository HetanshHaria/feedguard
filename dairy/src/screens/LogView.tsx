/* The feed-safety log of one farm or one sack: by day, or what happened when. Shared as a PDF made by the server. */
import React, { useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";
import { dayText, errKey, Event, Log, sharePdf, useLive, when } from "../api";
import { Key, useT } from "../i18n";
import { Card, Choice, Page, T } from "../parts";
import { useC } from "../theme";
import { Btn, StateChip, stateWord } from "../ui";

const KINDS = ["created", "probe", "state", "alert", "used", "dried", "discarded", "moved", "note", "visit"];

export default function LogView({ code, name, sack, back }: { code: string; name: string; sack?: string; back: () => void }) {
  const { t } = useT(), C = useC();
  const [days, setDays] = useState(30), [tab, setTab] = useState<"day" | "line">("day"), [busy, setBusy] = useState(false);
  const path = `/dairy/farms/${code}/log?days=${days}${sack ? "&sack=" + sack : ""}`;
  const live = useLive<Log>(path), sacks = live.data?.log.sacks || [];
  const many = !sack;
  const byDay = sacks.flatMap(s => s.days.map(d => ({ ...d, sack: s.name, id: s.id }))).sort((a, b) => b.day.localeCompare(a.day));
  const events = sacks.flatMap(s => s.timeline.map(e => ({ ...e, sack: s.name }))).filter(e => KINDS.includes(e.kind)).sort((a, b) => b.t - a.t);
  const title = (e: Event) => (e.kind === "state" ? t("k_state", { s: t(stateWord(e.state ?? null)) }) : t(`k_${e.kind}` as Key));
  const pdf = async () => { setBusy(true); try { await sharePdf(path + "&format=pdf", name); } catch (e) { Alert.alert(t("sharePdf"), t(errKey(e, { 404: "farmGone" }))); } setBusy(false); };
  const empty = live.data && !(tab === "day" ? byDay : events).length;
  return (
    <Page title={`${t("log")}: ${name}`} onBack={back} live={live} gone>
      <Choice value={days} onChange={setDays} options={[7, 30, 90].map(n => [n, t("lastDays", { n })])} />
      <Choice value={tab} onChange={setTab} options={[["day", t("byDay")], ["line", t("timeline")]]} />
      <Btn icon="share" title={t("sharePdf")} busy={busy} disabled={!sacks.length} onPress={pdf} style={{ marginBottom: 14 }} />
      {!live.data && live.busy && <ActivityIndicator color={C.acc} size="large" />}
      {empty && <T muted>{t("noLog")}</T>}
      {tab === "day" ? byDay.map(d => (
        <Card key={d.id + d.day}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 }}><T b>{dayText(d.day)}</T><StateChip state={d.state} size={22} /></View>
          {many && <T b>{d.sack}</T>}
          <T muted>{t("highest")}</T>
          <T>CO₂ {d.co2_max} ppm · {t("humidity")} {d.rh_max}%{d.t_max > -99 ? ` · ${t("temp")} ${d.t_max} °C` : ""}</T>
        </Card>)) : events.map((e, i) => (
        <Card key={i}>
          <T muted>{when(e.t)}</T>
          {many && <T b>{e.sack}</T>}
          {e.kind === "state" ? <StateChip state={e.state ?? null} size={22} /> : <T b>{title(e)}</T>}
          {!!(e.name || e.reason || e.text) && <T>{[e.name, e.reason, e.text].filter(Boolean).join(" · ")}</T>}
        </Card>))}
      <T muted style={{ marginTop: 10 }}>{t("note")}</T>
    </Page>
  );
}
