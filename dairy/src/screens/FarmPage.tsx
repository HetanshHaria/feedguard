/* One farm: its open sacks in "use first" order, and the visit notes. */
import React, { useState } from "react";
import { Alert, Linking } from "react-native";
import { api, dayText, errKey, FarmPage as Data, Sack, useLive, when } from "../api";
import { Key, useT } from "../i18n";
import { Card, Choice, Input, Page, T, Warn } from "../parts";
import { Btn, StateChip } from "../ui";

const ADVICE: Record<string, Key> = { 0: "a0", 1: "a1", 2: "a2", 3: "a3", n: "an" };
export const feedKey = (f: string): Key => (["pellets", "cottonseed_cake", "maize", "groundnut_cake", "mixed", "chaff"].includes(f) ? `f_${f}` as Key : "f_other");

function SackCard({ s, onPress }: { s: Sack; onPress: () => void }) {
  const { t } = useT(), v = (n: number | null | undefined, unit: string) => (n == null ? "–" : n + unit);
  return (
    <Card>
      <StateChip state={s.state} />
      <T b style={{ fontSize: 20, lineHeight: 29, marginTop: 6 }}>{s.name}</T>
      <T>{t(ADVICE[s.state ?? "n"])}</T>
      <T muted style={{ marginTop: 6 }}>{t("feed")}: {t(feedKey(s.feed))}</T>
      {!!s.supplier && <T muted>{t("supplier")}: {s.supplier}</T>}
      {!!s.batch && <T muted>{t("batch")}: {s.batch}</T>}
      {!!s.place && <T muted>{t("place")}: {s.place}</T>}
      {!!s.opened && <T muted>{t("opened")}: {dayText(s.opened)}</T>}
      {s.last && <>
        <T style={{ marginTop: 6 }}>CO₂ {v(s.last[1], " ppm")} · {t("humidity")} {v(s.last[2], "%")} · {t("temp")} {v(s.last[3], " °C")}</T>
        <T muted>{t("reading")}: {when(s.last[0])}</T>
      </>}
      {s.device && !s.device.online && <Warn>{t("probeOff", { t: when(s.device.offline_since || s.device.last_seen) })}</Warn>}
      <Btn ghost icon="file" title={t("log")} onPress={onPress} />
    </Card>
  );
}

function VisitForm({ code, sacks, onDone }: { code: string; sacks: Sack[]; onDone: (sent: boolean) => void }) {
  const { t } = useT();
  const [text, setText] = useState(""), [sack, setSack] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<Key | null>(null);
  const send = async () => {
    setBusy(true); setErr(null);
    try { await api(`/dairy/farms/${code}/visit`, { text: text.trim(), ...(sack ? { sack } : {}) }); onDone(true); } catch (e) { setErr(errKey(e, { 404: "farmGone" })); setBusy(false); }
  };
  return (
    <Card>
      <T b>{t("aboutWhat")}</T>
      <Choice value={sack} onChange={setSack} options={[["", t("wholeFarm")], ...sacks.map(s => [s.id, s.name] as [string, string])]} />
      <Input label={t("addVisit")} placeholder={t("visitPh")} value={text} onChangeText={setText} multiline maxLength={600} style={{ minHeight: 120, textAlignVertical: "top" }} />
      {err && <Warn>{t(err)}</Warn>}
      <Btn title={t("send")} busy={busy} disabled={!text.trim()} onPress={send} style={{ marginTop: 14 }} />
      <Btn ghost title={t("cancel")} onPress={() => onDone(false)} />
    </Card>
  );
}

export default function FarmPage({ code, name, back, openLog }: { code: string; name: string; back: () => void; openLog: (sack?: Sack) => void }) {
  const { t } = useT();
  const live = useLive<Data>(`/dairy/farms/${code}`), d = live.data;
  const [writing, setWriting] = useState(false), [sent, setSent] = useState(false);
  const leave = () => Alert.alert(t("leave"), t("leaveQ"), [{ text: t("cancel"), style: "cancel" },
    { text: t("leave"), style: "destructive", onPress: () => api(`/dairy/farms/${code}/leave`, {}).then(back, e => Alert.alert(t("leave"), t(errKey(e)))) }]);
  return (
    <Page title={d?.farm.farm || name} onBack={back} live={live} gone>
      {d && <>
        {!!(d.farm.farmer || d.farm.village) && <T style={{ marginBottom: 6 }}>{[d.farm.farmer, d.farm.village].filter(Boolean).join(" · ")}</T>}
        {!!d.farm.phone && <Btn ghost icon="phone" title={t("call")} onPress={() => Linking.openURL("tel:" + d.farm.phone.replace(/[^\d+]/g, "")).catch(() => {})} />}
        <Btn ghost icon="file" title={t("log")} onPress={() => openLog()} />
        <T h style={{ marginTop: 14, marginBottom: 8 }}>{t("sacks")}</T>
        {d.farm.sacks.length ? d.farm.sacks.map(s => <SackCard key={s.id} s={s} onPress={() => openLog(s)} />) : <T muted>{t("noSacks")}</T>}
        <T h style={{ marginTop: 14, marginBottom: 8 }}>{t("visits")}</T>
        {sent && <Warn ok>{t("noteSent")}</Warn>}
        {writing ? <VisitForm code={code} sacks={d.farm.sacks} onDone={ok => { setWriting(false); setSent(ok); if (ok) live.reload(); }} />
          : <Btn icon="edit" title={t("addVisit")} onPress={() => { setSent(false); setWriting(true); }} style={{ marginBottom: 14 }} />}
        {d.visits.length ? d.visits.map(v => (
          <Card key={v.id}><T b>{v.by}{v.sack_name ? " · " + v.sack_name : ""}</T><T>{v.text}</T><T muted>{when(v.t)}</T></Card>)) : <T muted>{t("noVisits")}</T>}
        <Btn danger icon="log-out" title={t("leave")} onPress={leave} style={{ marginTop: 24 }} />
      </>}
    </Page>
  );
}
