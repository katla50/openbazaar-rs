import { useCallback, useEffect, useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, View } from "react-native";

import { t } from "../../i18n";
import { allowNotifications, turnPushOff, turnPushOn } from "../push.ts";
import { fetchDevices, removeDevice, type Device } from "../remoteApi.ts";
import { forget, useSession } from "../session.ts";
import { ago, Button, Card, LINE, NAVY, Notice, ui } from "../ui.tsx";
import { PairAnother } from "./PairAnother.tsx";

function viaLabel(via: string): string {
  if (via === "lan") return t("native.node.homeWifi");
  if (via === "local") return t("native.via.local");
  return "Tor";
}

function DeviceRow({ device, onRemove }: { device: Device; onRemove: () => void }) {
  return (
    <View style={styles.device}>
      <View style={styles.deviceHead}>
        <Text style={styles.deviceName}>
          {device.name}
          {device.thisDevice ? t("native.settings.thisPhoneSuffix") : ""}
        </Text>
        <Text style={ui.muted}>{device.platform || device.kind}</Text>
      </View>
      <Text style={ui.muted}>
        {t("native.settings.lastSeen", { when: ago(device.lastSeen) })}
        {device.lastVia ? t("native.settings.viaSuffix", { via: viaLabel(device.lastVia) }) : ""}
        {t("native.settings.pushSuffix", { state: device.push.enabled ? t("homeDevices.pushOn") : t("homeDevices.pushOff") })}
      </Text>
      <Button label={device.thisDevice ? t("native.settings.removeThisPhone") : t("homeDevices.remove")} kind="danger" onPress={onRemove} />
    </View>
  );
}

export function SettingsScreen() {
  const session = useSession();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pairing, setPairing] = useState(false);

  const load = useCallback(async () => {
    try {
      setDevices(await fetchDevices());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.settings.loadFailed"));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const confirmRemove = (device: Device) => {
    const removeIt = async (rotate: boolean) => {
      try {
        if (device.thisDevice) await forget(true);
        else await removeDevice(device.id, rotate);
        await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : t("native.settings.removeFailed"));
      }
    };
    Alert.alert(t("native.settings.removeTitle", { name: device.name }), t("native.settings.removeBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("homeDevices.remove"), style: "destructive", onPress: () => void removeIt(false) },
      ...(device.thisDevice ? [] : [{ text: t("native.settings.removeAndMove"), style: "destructive" as const, onPress: () => void removeIt(true) }]),
    ]);
  };

  const togglePush = async (on: boolean) => {
    setPushBusy(true);
    setError(null);
    try {
      await (on ? turnPushOn() : turnPushOff());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.settings.pushFailed"));
    } finally {
      setPushBusy(false);
    }
  };

  if (pairing) return <PairAnother onDone={() => (setPairing(false), void load())} />;

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("nav.settings")}</Text>
      {error ? <Notice tone="error" text={error} /> : null}
      <Card title={t("native.settings.notifications")}>
        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>{t("native.settings.wakeLabel")}</Text>
          <Switch value={session.pairing?.pushEnabled ?? false} disabled={pushBusy} onValueChange={on => void togglePush(on)} />
        </View>
        <Text style={ui.muted}>
          {t(Platform.OS === "android" ? "native.settings.pushNoteAndroid" : "native.settings.pushNoteOther")}
        </Text>
        {Platform.OS === "android" ? <Button label={t("native.settings.allowNotices")} kind="plain" onPress={() => void allowNotifications()} /> : null}
      </Card>
      <Card title={t("native.settings.devices")}>
        {devices === null && !error ? <Text style={ui.muted}>{t("directoryListing.loading")}</Text> : null}
        {devices?.map(device => <DeviceRow key={device.id} device={device} onRemove={() => confirmRemove(device)} />)}
        <Button label={t("native.pairAnother.title")} onPress={() => setPairing(true)} />
      </Card>
      <Card title={t("native.settings.thisPhone")}>
        <Button
          label={t("native.settings.forgetNode")}
          kind="danger"
          onPress={() =>
            Alert.alert(t("native.settings.forgetTitle"), t("native.settings.forgetBody"), [
              { text: t("common.cancel"), style: "cancel" },
              { text: t("native.settings.forget"), style: "destructive", onPress: () => void forget(true) },
            ])
          }
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  device: { gap: 12, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: LINE },
  deviceHead: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  deviceName: { fontSize: 16, fontWeight: "600", color: NAVY, flexShrink: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  switchLabel: { fontSize: 16, color: NAVY, flex: 1 },
});
