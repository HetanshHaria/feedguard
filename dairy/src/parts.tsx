/* Pieces shared by the screens. */
import React from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle } from "react-native";
import { errKey, when } from "./api";
import { Icon, State, StateIcon } from "./Icon";
import { useT } from "./i18n";
import { Palette, useC, useStyles } from "./theme";
import { stateWord } from "./ui";

export function T({ children, b, h, muted, style }: { children: React.ReactNode; b?: boolean; h?: boolean; muted?: boolean; style?: TextStyle | TextStyle[] }) {
  const C = useC(), { dir } = useT();
  return <Text accessibilityRole={h ? "header" : undefined} style={[{ fontSize: 17, lineHeight: 26, color: muted ? C.muted : C.text }, b && { fontWeight: "700", color: C.ink }, h && { fontSize: 22, lineHeight: 32, fontWeight: "700", color: C.ink }, dir, style]}>{children}</Text>;
}
export function Card({ children, onPress, style, label }: { children: React.ReactNode; onPress?: () => void; style?: ViewStyle; label?: string }) {
  const s = useStyles(make), C = useC();
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.card, pressed && { backgroundColor: C.line2 }, style]}>{children}</Pressable> : <View style={[s.card, style]}>{children}</View>;
}
export function Input({ label, ...p }: TextInputProps & { label: string }) {
  const s = useStyles(make), C = useC(), { dir } = useT();
  return <View style={{ marginTop: 14 }}><T b>{label}</T><TextInput accessibilityLabel={label} placeholderTextColor={C.muted} {...p} style={[s.input, dir, p.style]} /></View>;
}
/** One choice out of a few, as big chips. */
export function Choice<V extends string | number>({ value, options, onChange }: { value: V; options: [V, string][]; onChange: (v: V) => void }) {
  const s = useStyles(make), C = useC();
  return <View style={s.chips}>{options.map(([v, label]) => (
    <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} style={[s.chip, v === value && { backgroundColor: C.btn, borderColor: C.btn }]}>
      <Text style={{ fontSize: 17, fontWeight: "600", color: v === value ? C.onBtn : C.ink }}>{label}</Text>
    </Pressable>))}</View>;
}
/** "2 Use first": number, icon and word of every state that occurs. */
export function Counts({ list }: { list: [State, number][] }) {
  const C = useC(), { t } = useT();
  return <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 6, marginTop: 8 }}>{list.filter(x => x[1] > 0).map(([st, n]) => (
    <View key={String(st)} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <StateIcon state={st} size={20} /><Text style={{ fontSize: 17, fontWeight: "600", color: C.state[st ?? "n"] }}>{n} {t(stateWord(st))}</Text>
    </View>))}</View>;
}
export function Warn({ children, ok }: { children: React.ReactNode; ok?: boolean }) {
  const s = useStyles(make), C = useC();
  return <View style={[s.warn, ok && { backgroundColor: C.soft }]} accessibilityLiveRegion="polite"><Icon name={ok ? "check-circle" : "alert-triangle"} size={22} color={C.state[ok ? 1 : 2]} /><T style={{ flex: 1, color: C.ink }}>{children}</T></View>;
}

/** Header, pull to refresh, "saved copy" and error messages of a live screen. */
export function Page({ title, onBack, live, gone, children }: { title: string; onBack?: () => void; children: React.ReactNode; gone?: boolean;
  live?: { data: unknown; at: number; error: unknown; busy: boolean; reload: () => void } }) {
  const s = useStyles(make), C = useC(), { t, dir } = useT();
  return (
    <View style={{ flex: 1 }}>
      <View style={s.head}>
        {onBack && <Pressable onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel={t("back")}><Icon name="arrow-left" size={26} color={C.ink} /></Pressable>}
        <Text style={[s.title, dir]} numberOfLines={2} accessibilityRole="header">{title}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled"
        refreshControl={live && <RefreshControl refreshing={live.busy && !live.data} onRefresh={live.reload} colors={[C.btn]} tintColor={C.acc} />}>
        {!!live?.error && <Warn>{live.data && errKey(live.error) === "noNet" ? t("oldCopy", { t: when(live.at) }) : t(errKey(live.error, gone ? { 404: "farmGone" } : {}))}</Warn>}
        {children}
        {!!live?.data && !live.error && <T muted style={{ textAlign: "center", marginTop: 8 }}>{t("updated", { t: when(live.at) })}</T>}
      </ScrollView>
    </View>
  );
}
const make = (C: Palette) => StyleSheet.create({
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 16, marginBottom: 12 },
  input: { fontSize: 19, color: C.ink, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, minHeight: 54, marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginVertical: 10 },
  chip: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  warn: { flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: C.warn, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 14, marginVertical: 10 },
  head: { flexDirection: "row", alignItems: "center", minHeight: 60, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line, backgroundColor: C.card },
  back: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, fontSize: 22, lineHeight: 30, fontWeight: "700", color: C.ink, paddingHorizontal: 8 }
});
