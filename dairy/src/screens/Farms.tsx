/* All joined farms, the ones that need help first (the server sorts them). */
import React, { useState } from "react";
import { View } from "react-native";
import { api, errKey, Farm, useLive, when } from "../api";
import { Icon, State } from "../Icon";
import { Key, useT } from "../i18n";
import { Card, Counts, Input, Page, T, Warn } from "../parts";
import { useC } from "../theme";
import { Btn, StateChip } from "../ui";

export const worst = (c: Farm["counts"]): State => (c.red ? 3 : c.amber ? 2 : c.green ? 1 : c.learning ? 0 : null);

export default function Farms({ open }: { open: (code: string, name: string) => void }) {
  const { t } = useT(), C = useC();
  const live = useLive<{ farms: Farm[] }>("/dairy/farms"), farms = live.data?.farms;
  const [adding, setAdding] = useState(false), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<Key | null>(null);
  /* Also takes the whole link the farmer shares (…/dairy/?code=ABC234). */
  const type = (v: string) => setCode((/code=([a-z0-9]{6})/i.exec(v)?.[1] || v).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
  const join = async () => {
    setBusy(true); setErr(null);
    try { const r = await api<{ farm: Farm }>("/dairy/join", { code }); setAdding(false); setCode(""); live.reload(); open(r.farm.code, r.farm.farm); }
    catch (e) { setErr(errKey(e, { 404: "codeBad" })); }
    setBusy(false);
  };
  return (
    <Page title={t("farms")} live={live}>
      {adding || farms?.length === 0 ? (
        <Card>
          {farms?.length === 0 && <T h>{t("noFarms")}</T>}
          <T>{t("joinHelp")}</T>
          <Input label={t("joinFarm")} value={code} onChangeText={type} autoCapitalize="characters" autoCorrect={false} autoComplete="off" placeholder="ABC234" style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} />
          {err && <Warn>{t(err)}</Warn>}
          <Btn title={t("join")} busy={busy} disabled={code.length !== 6} onPress={join} style={{ marginTop: 14 }} />
          {adding && <Btn ghost title={t("cancel")} onPress={() => { setAdding(false); setErr(null); }} />}
        </Card>
      ) : <Btn icon="plus" title={t("joinFarm")} onPress={() => setAdding(true)} style={{ marginTop: 0, marginBottom: 14 }} />}
      {farms?.map(f => (
        <Card key={f.code} onPress={() => open(f.code, f.farm)}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}><StateChip state={worst(f.counts)} /></View><Icon name="chevron-right" size={26} color={C.muted} />
          </View>
          <T b style={{ fontSize: 17, lineHeight: 25, marginTop: 6 }}>{f.farm}</T>
          {!!f.village && <T>{f.village}</T>}
          <Counts list={[[3, f.counts.red], [2, f.counts.amber], [1, f.counts.green], [0, f.counts.learning]]} />
          {f.offline > 0 && <T muted style={{ marginTop: 6 }}>{t("probesOff", { n: f.offline })}</T>}
          {!!f.updated && <T muted>{t("updated", { t: when(f.updated) })}</T>}
        </Card>))}
    </Page>
  );
}
