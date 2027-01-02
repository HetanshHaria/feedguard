/* FeedGuard Dairy (Android + iPhone): read-only view of the farms that shared a code, plus visit notes. */
import React, { useEffect, useState } from "react";
import { BackHandler, Modal, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { restore, whenSignedOut } from "./api";
import { I18nProvider, Key, useT } from "./i18n";
import { Icon, IconName } from "./Icon";
import Farms from "./screens/Farms";
import FarmPage from "./screens/FarmPage";
import LogView from "./screens/LogView";
import MapScreen from "./screens/MapScreen";
import Settings from "./screens/Settings";
import SignIn from "./screens/SignIn";
import { useC, useScheme } from "./theme";
import UpdateGate from "./Update";
import Video from "./Video";
import Walkthrough, { Step } from "./Walkthrough";

const SEEN = "fgd.walkthrough.v1";
const STEPS: Step[] = [
  { art: "logo", title: "w1t", body: "w1b" }, { art: "mail", title: "w2t", body: "w2b" }, { art: "key", title: "w3t", body: "w3b" },
  { art: "states", title: "w4t", body: "w4b" }, { art: "edit", title: "w5t", body: "w5b" }
];
const TABS = [["farms", "home"], ["map", "map"], ["settings", "settings"]] as const satisfies readonly (readonly [Key, IconName])[];
type Tab = typeof TABS[number][0];

function Main() {
  const C = useC(), { t } = useT();
  const [seen, setSeen] = useState<boolean | null>(null), [inside, setInside] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("farms");
  const [farm, setFarm] = useState<{ code: string; name: string } | null>(null);
  const [log, setLog] = useState<{ sack?: string; name: string } | null>(null);
  const [guide, setGuide] = useState(false), [video, setVideo] = useState(false);

  useEffect(() => {
    whenSignedOut(() => { setInside(false); setFarm(null); setLog(null); setTab("farms"); });
    AsyncStorage.getItem(SEEN).then(v => setSeen(v === "1"), () => setSeen(false)); restore().then(setInside);
  }, []);
  const back = () => (log ? setLog(null) : farm ? setFarm(null) : setTab("farms"));
  const deep = !!inside && (!!log || !!farm || tab !== "farms");
  useEffect(() => {
    if (!deep) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => sub.remove();
  });
  const guideDone = () => { AsyncStorage.setItem(SEEN, "1").catch(() => {}); setSeen(true); setGuide(false); };
  const videoBox = <Video visible={video} onClose={() => setVideo(false)} />;

  if (seen === null || inside === null) return null;
  if (!seen) return <><Walkthrough steps={STEPS} onDone={guideDone} onVideo={() => setVideo(true)} />{videoBox}</>;
  return (<>
    {!inside ? <SignIn onDone={() => setInside(true)} onHelp={() => setGuide(true)} /> : (
      <SafeAreaView style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          {tab === "map" ? <MapScreen /> : tab === "settings" ? <Settings onHelp={() => setGuide(true)} onVideo={() => setVideo(true)} />
            : farm && log ? <LogView code={farm.code} name={log.name} sack={log.sack} back={back} />
            : farm ? <FarmPage code={farm.code} name={farm.name} back={back} openLog={s => setLog(s ? { sack: s.id, name: s.name } : { name: farm.name })} />
            : <Farms open={(code, name) => setFarm({ code, name })} />}
        </View>
        <View style={{ flexDirection: "row", borderTopWidth: 1, borderColor: C.line, backgroundColor: C.card }} accessibilityRole="tablist">
          {TABS.map(([k, icon]) => (
            <Pressable key={k} onPress={() => { if (k === tab) { setFarm(null); setLog(null); } setTab(k); }} accessibilityRole="tab" accessibilityState={{ selected: k === tab }}
              style={{ flex: 1, minHeight: 64, alignItems: "center", justifyContent: "center", gap: 3, borderTopWidth: 3, borderColor: k === tab ? C.acc : "transparent" }}>
              <Icon name={icon} size={26} color={k === tab ? C.acc : C.muted} />
              <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "600", color: k === tab ? C.acc : C.muted }}>{t(k)}</Text>
            </Pressable>))}
        </View>
      </SafeAreaView>)}
    <Modal visible={guide} animationType="slide" onRequestClose={() => setGuide(false)}>
      <SafeAreaProvider><Walkthrough steps={STEPS} onDone={guideDone} onVideo={() => { setGuide(false); setVideo(true); }} /></SafeAreaProvider>
    </Modal>
    {videoBox}
  </>);
}

export default function App() {
  const C = useC(), scheme = useScheme();
  return <SafeAreaProvider style={{ backgroundColor: C.bg }}><StatusBar style={scheme === "dark" ? "light" : "dark"} /><I18nProvider><UpdateGate app="dairy_"><Main /></UpdateGate></I18nProvider></SafeAreaProvider>;
}
