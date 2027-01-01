/* Small building blocks: big buttons, state chip, language picker. Tap targets are 48 or more, text 16 or more. */
import React, { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Icon, IconName, State, StateIcon } from "./Icon";
import { Key, LANGS, useT } from "./i18n";
import { Palette, useC, useStyles } from "./theme";

export function Btn({ title, onPress, icon, ghost, danger, disabled, busy, style }: {
  title: string; onPress: () => void; icon?: IconName; ghost?: boolean; danger?: boolean; disabled?: boolean; busy?: boolean; style?: ViewStyle;
}) {
  const C = useC(), s = useStyles(make);
  const plain = ghost || danger, fg = danger ? C.bad : ghost ? C.ink : C.onBtn;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.btn, plain ? s.ghost : { backgroundColor: pressed ? C.btnDown : C.btn }, plain && pressed && { backgroundColor: C.line2 }, disabled && { opacity: 0.5 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : <>
        {icon && <Icon name={icon} size={22} color={fg} />}
        <Text style={[s.btnT, { color: fg }]}>{title}</Text>
      </>}
    </Pressable>
  );
}

const WORD: Record<string, Key> = { 0: "s0", 1: "s1", 2: "s2", 3: "s3", n: "sn" };
export const stateWord = (state: State): Key => WORD[state ?? "n"];
export function StateChip({ state, size = 26 }: { state: State; size?: number }) {
  const C = useC(), { t } = useT();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
      <StateIcon state={state} size={size} />
      <Text style={{ fontSize: size > 26 ? 22 : 18, fontWeight: "700", color: C.state[state ?? "n"], flexShrink: 1 }}>{t(stateWord(state))}</Text>
    </View>
  );
}

export function LangPicker() {
  const { lang, setLang, t, dir } = useT();
  const C = useC(), s = useStyles(make);
  const [open, setOpen] = useState(false);
  const name = LANGS.find(l => l[0] === lang)![1];
  return (<>
    <Pressable style={({ pressed }) => [s.lang, pressed && { backgroundColor: C.line2 }]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${t("language")}: ${name}`}>
      <Icon name="globe" size={22} /><Text style={s.langT}>{name}</Text><Icon name="chevron-down" size={20} color={C.muted} />
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={s.shade}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessibilityLabel={t("close")} />
        <View style={s.sheet}>
          <Text style={[s.sheetH, dir]}>{t("chooseLang")}</Text>
          <ScrollView>{LANGS.map(([code, label]) => (
            <Pressable key={code} style={({ pressed }) => [s.row, (pressed || code === lang) && { backgroundColor: C.soft }]} onPress={() => { setLang(code); setOpen(false); }}
              accessibilityRole="button" accessibilityState={{ selected: code === lang }}>
              <Text style={[s.rowT, code === lang && { color: C.acc, fontWeight: "700" }]}>{label}</Text>
              {code === lang && <Icon name="check" size={24} color={C.acc} />}
            </Pressable>))}</ScrollView>
        </View>
      </View>
    </Modal>
  </>);
}

const make = (C: Palette) => StyleSheet.create({
  btn: { minHeight: 54, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 8, marginVertical: 6, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center" },
  ghost: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  btnT: { fontSize: 18, fontWeight: "600", flexShrink: 1, textAlign: "center" },
  lang: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  langT: { fontSize: 18, fontWeight: "600", color: C.ink },
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 24 },
  sheet: { backgroundColor: C.card, borderRadius: 12, maxHeight: "85%", overflow: "hidden" },
  sheetH: { fontSize: 20, fontWeight: "700", color: C.ink, padding: 18 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 54, paddingHorizontal: 20, borderTopWidth: 1, borderColor: C.line2 },
  rowT: { fontSize: 20, color: C.ink }
});
