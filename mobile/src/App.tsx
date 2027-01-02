/* FeedGuard for farmers (Android + iPhone): the web app in a WebView, plus what a phone browser cannot do:
   Bluetooth to the probe, phone alerts, saving files, the first-run walkthrough and the setup video. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, BackHandler, Linking, Modal, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import * as Notifications from "expo-notifications";
import * as Sharing from "expo-sharing";
import { handle as ble } from "./ble";
import { I18nProvider, isLang, Lang, useT } from "./i18n";
import { Icon } from "./Icon";
import { signedIn, signedOut } from "./push";
import { BASE, setThemeMode, useC, useScheme, useThemeMode, VERSION } from "./theme";
import { Btn, LangPicker } from "./ui";
import UpdateGate from "./Update";
import Video from "./Video";
import Walkthrough, { Step } from "./Walkthrough";

const SEEN = "fg.walkthrough.v1", STALE_MS = 30 * 60 * 1000;
const STEPS: Step[] = [
  { art: "logo", title: "w1t", body: "w1b" }, { art: "bluetooth", title: "w2t", body: "w2b" }, { art: "package", title: "w3t", body: "w3b" },
  { art: "states", title: "w4t", body: "w4b" }, { art: "bell", title: "w5t", body: "w5b" }
];
const ours = (url: string) => url === BASE || url.startsWith(BASE + "/");

/* Runs before the page's own scripts: tells it that it is inside the app and whether the phone is in dark mode,
   and keeps the language ("fg-lang") and the screen colours ("fg-theme") the same on both sides. */
const inject = (lang: Lang, scheme: string, mode: string) => `(function(){
  window.__fgNativeInfo = ${JSON.stringify({ platform: Platform.OS, version: VERSION, apiBase: "", scheme })};
  try { if (!localStorage.getItem("fg-theme")) localStorage.setItem("fg-theme", ${JSON.stringify(mode)}); } catch (e) {}
  window.addEventListener("fg-theme", function (e) { try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: "theme", mode: e.detail.mode })); } catch (x) {} });
  try { localStorage.setItem("fg-lang", ${JSON.stringify(lang)});
    var set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { set.apply(this, arguments);
      if (k === "fg-lang" && this === window.localStorage) window.ReactNativeWebView.postMessage(JSON.stringify({ type: "lang", lang: String(v) })); };
  } catch (e) {}
})(); true;`;

function Bar() { return <StatusBar style={useScheme() === "dark" ? "light" : "dark"} />; }

async function saveFile(name: unknown, base64: string, mime: unknown) {
  const file = FileSystem.cacheDirectory + (String(name || "").replace(/[^\w.-]+/g, "-").replace(/^[.-]+/, "").slice(-80) || "feedguard-file");
  await FileSystem.writeAsStringAsync(file, base64, { encoding: FileSystem.EncodingType.Base64 });
  await Sharing.shareAsync(file, mime ? { mimeType: String(mime) } : {});
}

function Main() {
  const C = useC(), scheme = useScheme(), mode = useThemeMode(), { t, dir, lang, setLang } = useT();
  const web = useRef<WebView>(null), loaded = useRef(false), webLang = useRef<Lang>(lang), sack = useRef<string | null>(null);
  const [seen, setSeen] = useState<boolean | null>(null);
  const [guide, setGuide] = useState(false);
  const [video, setVideo] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canBack, setCanBack] = useState(false);

  useEffect(() => { AsyncStorage.getItem(SEEN).then(v => setSeen(v === "1"), () => setSeen(false)); }, []);
  const guideDone = () => { AsyncStorage.setItem(SEEN, "1").catch(() => {}); setSeen(true); setGuide(false); };

  const js = useCallback((code: string) => web.current?.injectJavaScript(code + "; true;"), []);
  const push = useCallback((msg: object) => js(`window.__fgNative && window.__fgNative(${JSON.stringify(msg)})`), [js]);

  /* Language picked in the app while the page is open: hand it over and redraw the page. */
  useEffect(() => {
    if (lang === webLang.current) return;
    webLang.current = lang;
    if (loaded.current) js(`localStorage.setItem("fg-lang", ${JSON.stringify(lang)}); location.reload()`);
  }, [lang, js]);

  /* The phone switched between light and dark: tell the page, which follows it when its colours are on auto. */
  useEffect(() => { if (loaded.current) js(`window.fgTheme && window.fgTheme.setSystem(${JSON.stringify(scheme)})`); }, [scheme, js]);

  /* A tapped alert opens its sack, also when the tap started the app. */
  const openSack = useCallback(() => {
    if (!sack.current || !loaded.current) return;
    js(`location.hash = ${JSON.stringify("#/sack/" + sack.current)}`); sack.current = null;
  }, [js]);
  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const id = tapped?.notification.request.content.data?.sack;
    if (typeof id === "string" && /^[\w-]{1,40}$/.test(id)) { sack.current = id; setGuide(false); setVideo(false); openSack(); }
  }, [tapped, openSack]);

  /* After half an hour in the background, load the newest page. */
  useEffect(() => {
    let away = 0;
    const sub = AppState.addEventListener("change", st => {
      if (st === "background") away = Date.now();
      else if (st === "active" && away) { if (Date.now() - away > STALE_MS) web.current?.reload(); away = 0; }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (!canBack || failed) return false; web.current?.goBack(); return true; });
    return () => sub.remove();
  }, [canBack, failed]);

  const onMessage = async (e: WebViewMessageEvent) => {
    if (!ours(e.nativeEvent.url)) return;
    let m: any; try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
    switch (m?.type) {
      case "ble":
        try { push({ id: m.id, ok: true, result: await ble(m.op, m, push, t) }); }
        catch (err: any) { push({ id: m.id, ok: false, error: String(err?.message || err) }); }
        break;
      case "session": if (typeof m.session === "string" && m.session) signedIn(m.session, t("channel")); else signedOut(); break;
      case "signout": await signedOut(); push({ event: "signedout" }); break;      // the phone is off the alert list: the page may now end the session
      case "download": try { await saveFile(m.name, String(m.base64), m.mime); } catch { Alert.alert("FeedGuard", t("fileErr")); } break;
      case "theme": setThemeMode(m.mode); break;
      case "lang": if (isLang(m.lang) && m.lang !== lang) { webLang.current = m.lang; setLang(m.lang); } break;
      case "walkthrough": setGuide(true); break;
      case "video": setVideo(true); break;
      case "update": Linking.openURL(/^https:\/\//.test(m.info?.url) ? m.info.url : BASE + "/download/").catch(() => {}); break;
    }
  };
  /* Our own pages stay in the app. Links to WhatsApp, phone calls, mail and other sites open in their own apps. */
  const allow = (r: { url: string; isTopFrame?: boolean }) => {
    if (ours(r.url) || r.url.startsWith("about:") || r.isTopFrame === false) return true;
    if (/^(https?|tel|mailto|sms|whatsapp):/i.test(r.url)) Linking.openURL(r.url).catch(() => {});
    return false;
  };

  const spinner = <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, justifyContent: "center" }]}><ActivityIndicator color={C.acc} size="large" /></View>;
  const videoBox = <Video visible={video} onClose={() => setVideo(false)} />;
  if (seen === null) return spinner;
  if (!seen) return <><Walkthrough steps={STEPS} onDone={guideDone} onVideo={() => setVideo(true)} />{videoBox}</>;
  if (failed) return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 24 }}>
      <View style={{ alignItems: "center" }}><Icon name="wifi-off" size={64} color={C.acc} /></View>
      <Text style={[{ fontSize: 21, fontWeight: "600", color: C.ink, marginTop: 16 }, dir]}>{t("offlineT")}</Text>
      <Text style={[{ fontSize: 16, lineHeight: 25, color: C.text, marginVertical: 12 }, dir]}>{t("offlineB")}</Text>
      <Btn icon="refresh" title={t("tryAgain")} onPress={() => setFailed(false)} />
      <Btn ghost icon="help" title={t("howTo")} onPress={() => setSeen(false)} />
      <View style={{ marginTop: 14 }}><LangPicker /></View>
    </SafeAreaView>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <WebView ref={web} source={{ uri: BASE + "/app/" }} injectedJavaScriptBeforeContentLoaded={inject(lang, scheme, mode)} style={{ flex: 1, backgroundColor: C.bg }}
        domStorageEnabled forceDarkOn={false} setSupportMultipleWindows={false} allowsBackForwardNavigationGestures textZoom={100}
        startInLoadingState renderLoading={() => spinner} applicationNameForUserAgent={`FeedGuard/${VERSION}`}
        onMessage={onMessage} onShouldStartLoadWithRequest={allow} onNavigationStateChange={n => setCanBack(n.canGoBack)}
        onLoadStart={() => { loaded.current = false; }} onLoadEnd={() => { loaded.current = true; openSack(); }}
        onError={() => { loaded.current = false; setFailed(true); }}
        onRenderProcessGone={() => setFailed(true)} onContentProcessDidTerminate={() => web.current?.reload()} />
      <Modal visible={guide} animationType="slide" onRequestClose={() => setGuide(false)}>
        <SafeAreaProvider><Walkthrough steps={STEPS} onDone={guideDone} onVideo={() => { setGuide(false); setVideo(true); }} /></SafeAreaProvider>
      </Modal>
      {videoBox}
    </SafeAreaView>
  );
}

export default function App() {
  return <SafeAreaProvider><Bar /><I18nProvider><UpdateGate app=""><Main /></UpdateGate></I18nProvider></SafeAreaProvider>;
}
