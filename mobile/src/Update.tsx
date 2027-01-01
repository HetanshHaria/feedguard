/* New versions (the farmer web app shows its own "new version" notice, so here only the dairy app has a banner). JavaScript fixes arrive by themselves through EAS Update; a new APK or store build is offered here.
   Below the minimum version set in the admin portal the app stops and asks for the update. */
import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Updates from "expo-updates";
import { Icon } from "./Icon";
import { useT } from "./i18n";
import { BASE, useC, VERSION } from "./theme";
import { Btn } from "./ui";

async function ota() {
  if (!Updates.isEnabled || __DEV__) return;
  try { if ((await Updates.checkForUpdateAsync()).isAvailable) await Updates.fetchUpdateAsync(); } catch {}   // used at the next start, never in the middle of work
}

export default function UpdateGate({ app, children }: { app: "" | "dairy_"; children: React.ReactNode }) {
  const C = useC(), { t, dir } = useT();
  const [u, setU] = useState<{ v: string; url: string; required: boolean } | null>(null);
  useEffect(() => {
    let last = 0;
    const check = async () => {
      if (Date.now() - last < 6 * 3600e3) return;
      try {
        const r = await fetch(`${BASE}/api/app/latest?platform=${app}${Platform.OS === "ios" ? "ios" : "android"}&v=${VERSION}`);
        if (!r.ok) return;
        const j = await r.json(); last = Date.now();
        setU(j.update || j.required ? { v: String(j.latest), url: /^https:\/\//.test(j.url) ? j.url : BASE + "/download/", required: !!j.required } : null);
      } catch { /* no internet: try again when the app is opened again */ }
      ota();
    };
    check();
    const sub = AppState.addEventListener("change", st => { if (st === "active") check(); });
    return () => sub.remove();
  }, [app]);
  const open = () => { if (u) Linking.openURL(u.url).catch(() => {}); };
  if (u?.required) return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 24 }}>
      <Text style={[{ fontSize: 26, fontWeight: "700", color: C.ink }, dir]}>{t("updNeedT")}</Text>
      <Text style={[{ fontSize: 19, lineHeight: 29, color: C.text, marginVertical: 14 }, dir]}>{t("updNeedB")}</Text>
      <Btn title={t("updBtn")} onPress={open} />
    </SafeAreaView>
  );
  return (<>
    {u && app && <SafeAreaView edges={["top"]} style={{ backgroundColor: C.btn }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Pressable onPress={open} accessibilityRole="button" style={{ flex: 1, minHeight: 52, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6 }}>
          <Text style={[{ color: C.onBtn, fontSize: 17, fontWeight: "600" }, dir]}>{t("updT", { v: u.v })}</Text>
        </Pressable>
        <Pressable onPress={() => setU(null)} accessibilityRole="button" accessibilityLabel={t("close")} style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center" }}><Icon name="x" size={24} color={C.onBtn} /></Pressable>
      </View>
    </SafeAreaView>}
    <View style={{ flex: 1 }}>{children}</View>
  </>);
}
