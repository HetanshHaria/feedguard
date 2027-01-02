import React, { useEffect, useState } from "react";
import { Alert } from "react-native";
import { Account, api, errKey, signOut, useLive } from "../api";
import { Key, useT } from "../i18n";
import { Card, Input, Page, T, Warn } from "../parts";
import { nextThemeMode, setThemeMode, useThemeMode, VERSION } from "../theme";
import { Btn, LangPicker } from "../ui";

export default function Settings({ onHelp, onVideo }: { onHelp: () => void; onVideo: () => void }) {
  const { t, lang } = useT(), mode = useThemeMode();
  const live = useLive<{ account: Account }>("/me"), me = live.data?.account;
  const [name, setName] = useState<string | null>(null), [org, setOrg] = useState<string | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Key | null>(null);
  useEffect(() => { api("/me", { settings: { lang } }).catch(() => {}); }, [lang]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await api("/me", { name: (name ?? me?.name ?? "").trim(), org: (org ?? me?.org ?? "").trim() }); setMsg("saved"); live.reload(); } catch (e) { setMsg(errKey(e)); }
    setBusy(false);
  };
  const out = () => Alert.alert(t("signOut"), t("signOutQ"), [{ text: t("cancel"), style: "cancel" }, { text: t("signOut"), style: "destructive", onPress: signOut }]);
  return (
    <Page title={t("settings")} live={live.error ? live : undefined}>
      <Card><T b style={{ marginBottom: 10 }}>{t("language")}</T><LangPicker /></Card>
      <Card><T b style={{ marginBottom: 10 }}>{t("screenColours")}</T>
        <Btn ghost icon={mode === "dark" ? "moon" : mode === "light" ? "sun" : "contrast"} title={t(mode === "dark" ? "themeDark" : mode === "light" ? "themeLight" : "themeAuto")} onPress={() => setThemeMode(nextThemeMode(mode))} /></Card>
      {me && <Card>
        <T muted>{me.email}</T>
        <Input label={t("yourName")} value={name ?? me.name} onChangeText={setName} maxLength={60} />
        <Input label={t("yourDairy")} value={org ?? me.org} onChangeText={setOrg} maxLength={80} />
        {msg && <Warn ok={msg === "saved"}>{t(msg)}</Warn>}
        <Btn title={t("save")} busy={busy} disabled={name === null && org === null} onPress={save} style={{ marginTop: 14 }} />
      </Card>}
      <Btn ghost icon="help" title={t("howTo")} onPress={onHelp} />
      <Btn ghost icon="play" title={t("watchVideo")} onPress={onVideo} />
      <Btn danger icon="log-out" title={t("signOut")} onPress={out} />
      <T muted style={{ textAlign: "center", marginTop: 16 }}>{t("version", { v: VERSION })}</T>
    </Page>
  );
}
