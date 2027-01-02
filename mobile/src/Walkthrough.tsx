/* First-run walkthrough: 5 steps, one clear picture each, few words. Reopened from Help. */
import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon, IconName } from "./Icon";
import { Key, useT } from "./i18n";
import { Palette, useC, useStyles } from "./theme";
import { Btn, LangPicker, StateChip } from "./ui";

/** art: an icon, "logo", or "states" (the three colours with their icons and words). */
export type Step = { art: IconName | "logo" | "states"; title: Key; body: Key };

export default function Walkthrough({ steps, onDone, onVideo }: { steps: Step[]; onDone: () => void; onVideo: () => void }) {
  const { t, dir } = useT();
  const C = useC(), s = useStyles(make);
  const [i, setI] = useState(0);
  const { art, title, body } = steps[i], last = i === steps.length - 1;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.top}>
        <LangPicker />
        {!last && <Pressable onPress={onDone} style={s.skip} accessibilityRole="button"><Text style={s.skipT}>{t("skip")}</Text></Pressable>}
      </View>
      <ScrollView contentContainerStyle={s.scroll}>
        <View style={s.art}>
          {art === "states" ? <View style={s.states}>{([1, 2, 3] as const).map(n => <StateChip key={n} state={n} size={40} />)}</View>
            : art === "logo" ? <Image source={require("../assets/icon.png")} style={s.logo} />
            : <View style={s.ring}><Icon name={art} size={72} color={C.brand} width={1.5} /></View>}
        </View>
        <Text style={s.step}>{i + 1} / {steps.length}</Text>
        <Text style={[s.h, dir]} accessibilityRole="header">{t(title)}</Text>
        <Text style={[s.p, dir]}>{t(body)}</Text>
      </ScrollView>
      <View style={s.foot}>
        {last && <Btn ghost icon="play" title={t("watchVideo")} onPress={onVideo} />}
        <View style={{ flexDirection: "row", gap: 10 }}>
          {i > 0 && <Btn ghost title={t("back")} onPress={() => setI(i - 1)} style={{ flex: 1 }} />}
          <Btn title={last ? t("start") : t("next")} onPress={() => (last ? onDone() : setI(i + 1))} style={{ flex: 2 }} />
        </View>
      </View>
    </SafeAreaView>
  );
}
const make = (C: Palette) => StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, minHeight: 60 },
  skip: { minHeight: 48, minWidth: 48, paddingHorizontal: 12, justifyContent: "center" }, skipT: { fontSize: 16, fontWeight: "600", color: C.muted },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  art: { minHeight: 190, alignItems: "center", justifyContent: "center", marginBottom: 20 },
  logo: { width: 150, height: 150, borderRadius: 33 },
  ring: { width: 150, height: 150, borderRadius: 75, backgroundColor: C.soft, alignItems: "center", justifyContent: "center" },
  states: { gap: 14, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 20 },
  step: { fontSize: 15, fontWeight: "600", color: C.muted },
  h: { fontSize: 21, lineHeight: 30, fontWeight: "600", color: C.ink, marginTop: 4 },
  p: { fontSize: 16, lineHeight: 25, color: C.text, marginTop: 10 },
  foot: { paddingHorizontal: 20, paddingBottom: 14 }
});
