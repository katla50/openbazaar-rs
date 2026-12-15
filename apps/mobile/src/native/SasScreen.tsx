import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { t } from "../i18n";
import { Button, CARD, LINE, MUTED, NAVY, Notice, ui } from "./ui.tsx";

export function SasScreen({ pictures, via, hardware, onCancel }: { pictures: { emoji: string; name: string }[]; via: "lan" | "tor"; hardware: boolean; onCancel: () => void }) {
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("native.sas.title")}</Text>
      <Text style={ui.subtitle}>{t("native.sas.subtitle")}</Text>
      <View style={styles.grid} accessibilityLabel={t("native.sas.picturesAria", { names: pictures.map(p => p.name).join(", ") })}>
        {pictures.map((picture, i) => (
          <View key={i} style={styles.tile}>
            <Text style={styles.emoji}>{picture.emoji}</Text>
            <Text style={styles.name}>{picture.name}</Text>
          </View>
        ))}
      </View>
      <View style={styles.waiting}>
        <ActivityIndicator color={NAVY} />
        <Text style={ui.muted}>{via === "lan" ? t("native.sas.waitingLan") : t("native.sas.waitingTor")}</Text>
      </View>
      <Notice text={t("native.sas.different")} />
      {!hardware ? <Notice text={t("native.sas.noHardware")} /> : null}
      <Button label={t("common.cancel")} kind="plain" onPress={onCancel} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 12 },
  tile: { flexBasis: "46%", flexGrow: 1, minHeight: 168, padding: 16, backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center", gap: 10 },
  emoji: { fontSize: 56 },
  name: { fontSize: 20, lineHeight: 27, textAlign: "center", fontWeight: "600", color: MUTED },
  waiting: { flexDirection: "row", alignItems: "center", gap: 10 },
});
