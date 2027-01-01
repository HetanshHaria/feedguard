/* The setup video, streamed from the website so it can be replaced without an app update. */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useVideoPlayer, VideoView } from "expo-video";
import { BASE, useC } from "./theme";
import { useT } from "./i18n";
import { Btn } from "./ui";

const URL = BASE + "/media/feedguard-setup.mp4";

function Player({ onClose }: { onClose: () => void }) {
  const C = useC(), { t, dir } = useT();
  const player = useVideoPlayer(URL, p => p.play());
  const [status, setStatus] = useState("loading");
  useEffect(() => { const sub = player.addListener("statusChange", e => setStatus(e.status)); return () => sub.remove(); }, [player]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", justifyContent: "center" }}>
        <VideoView player={player} style={StyleSheet.absoluteFill} nativeControls allowsFullscreen contentFit="contain" />
        {status === "loading" && <ActivityIndicator color="#fff" size="large" />}
      </View>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={[{ fontSize: 22, fontWeight: "700", color: C.ink }, dir]}>{t("videoTitle")}</Text>
        {status === "error" && <Text style={[{ fontSize: 18, lineHeight: 27, color: C.bad, marginTop: 10 }, dir]}>{t("videoErr")}</Text>}
        <Text style={[{ fontSize: 18, lineHeight: 30, color: C.text, marginVertical: 12 }, dir]}>{t("videoSteps")}</Text>
        {status === "error" && <Btn icon="globe" title={t("openBrowser")} onPress={() => Linking.openURL(URL)} />}
        <Btn ghost icon="x" title={t("close")} onPress={onClose} />
      </ScrollView>
    </SafeAreaView>
  );
}
export default function Video({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} supportedOrientations={["portrait", "landscape"]}>
      <SafeAreaProvider>{visible && <Player onClose={onClose} />}</SafeAreaProvider>
    </Modal>
  );
}
