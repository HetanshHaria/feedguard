/* Sign in by email code. New people also give their name, which the farmer sees on visit notes. */
import React, { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { errKey, requestCode, verify } from "../api";
import { Key, useT } from "../i18n";
import { Input, T, Warn } from "../parts";
import { Btn, LangPicker } from "../ui";

export default function SignIn({ onDone, onHelp }: { onDone: () => void; onHelp: () => void }) {
  const { t, lang } = useT();
  const [email, setEmail] = useState(""), [code, setCode] = useState(""), [name, setName] = useState(""), [org, setOrg] = useState("");
  const [sent, setSent] = useState<{ isNew: boolean } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState<Key | null>(null);
  const run = async (f: () => Promise<void>, own: Record<number, Key>) => { setBusy(true); setErr(null); try { await f(); } catch (e) { setErr(errKey(e, own)); } setBusy(false); };
  const mail = email.trim().toLowerCase();
  const ask = () => /^\S+@\S+\.\S+$/.test(mail) ? run(async () => setSent(await requestCode(mail)), { 400: "badEmail" }) : setErr("badEmail");
  const enter = () => run(async () => { await verify(mail, code, lang, sent!.isNew ? { name: name.trim(), org: org.trim() } : undefined); onDone(); }, { 400: "codeWrong" });
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 }}>
            <Image source={require("../../assets/icon.png")} style={{ width: 52, height: 52, borderRadius: 10 }} /><T h>FeedGuard Dairy</T>
          </View>
          <LangPicker />
          <T h style={{ marginTop: 20 }}>{t("signT")}</T>
          {!sent ? <>
            <Input label={t("email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" onSubmitEditing={ask} />
            {err && <Warn>{t(err)}</Warn>}
            <Btn title={t("sendCode")} icon="mail" busy={busy} disabled={!mail} onPress={ask} style={{ marginTop: 18 }} />
          </> : <>
            <T style={{ marginTop: 6 }}>{t("codeSent", { email: mail })}</T>
            <Input label={t("code6")} value={code} onChangeText={v => setCode(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
              style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} />
            {sent.isNew && <>
              <Input label={t("yourName")} value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
              <Input label={t("yourDairy")} value={org} onChangeText={setOrg} maxLength={80} />
            </>}
            {err && <Warn>{t(err)}</Warn>}
            <Btn title={t("signT")} busy={busy} disabled={code.length !== 6 || (sent.isNew && !name.trim())} onPress={enter} style={{ marginTop: 18 }} />
            <Btn ghost title={t("otherEmail")} onPress={() => { setSent(null); setCode(""); setErr(null); }} />
          </>}
          <Btn ghost icon="help" title={t("howTo")} onPress={onHelp} style={{ marginTop: 20 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
