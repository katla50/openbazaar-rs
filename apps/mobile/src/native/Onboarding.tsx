import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Device from "expo-device";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

import { t } from "../i18n";
import { PairingError, type PairingCode } from "../homeNode/pairing.ts";
import { parsePairingLink } from "../homeNode/protocol.ts";
import { wordsToSecret } from "../homeNode/words.ts";
import { awaitApproval, beginPairing, type PairingDraft, type PairStep } from "./pairFlow.ts";
import { SasScreen } from "./SasScreen.tsx";
import { Button, Card, Notice, NAVY, ui } from "./ui.tsx";

type Phase =
  | { name: "start" }
  | { name: "scan" }
  | { name: "working"; step: PairStep; detail?: string }
  | { name: "sas"; draft: PairingDraft }
  | { name: "ended"; message: string };

const STEPS: Record<PairStep, string> = {
  keys: "native.onboarding.step.keys",
  tor: "native.onboarding.step.tor",
  request: "native.onboarding.step.request",
};

function defaultName(): string {
  return (Device.deviceName ?? Device.modelName ?? t("native.onboarding.defaultName")).slice(0, 40);
}

export function Onboarding({ initialLink }: { initialLink: string | null }) {
  const [phase, setPhase] = useState<Phase>({ name: "start" });
  const [words, setWords] = useState("");
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const cancelled = useRef(false);
  const usedLink = useRef<string | null>(null);

  useEffect(() => () => void (cancelled.current = true), []);

  // The request and the wait for approval take minutes over Tor. A phone that
  // locks its screen meanwhile suspends the app and drops them.
  const waiting = phase.name === "working" || phase.name === "sas";
  useEffect(() => {
    if (!waiting) return;
    void activateKeepAwakeAsync("pairing").catch(() => null);
    return () => void deactivateKeepAwake("pairing").catch(() => null);
  }, [waiting]);

  const pair = async (code: PairingCode) => {
    setError(null);
    const label = name.trim();
    if (!label || label.length > 40) {
      setError(t("native.onboarding.nameInvalid"));
      return;
    }
    cancelled.current = false;
    try {
      const draft = await beginPairing(code, label, (step, detail) => setPhase({ name: "working", step, detail }));
      setPhase({ name: "sas", draft });
      const outcome = await awaitApproval(draft, () => cancelled.current);
      if (outcome === "rejected") setPhase({ name: "ended", message: t("native.onboarding.rejected") });
      if (outcome === "expired") setPhase({ name: "ended", message: t("native.onboarding.expired") });
    } catch (err) {
      setPhase({ name: "start" });
      setError(err instanceof PairingError || err instanceof Error ? err.message : t("native.onboarding.pairingFailed"));
    }
  };

  const fromLink = (text: string) => {
    const link = parsePairingLink(text);
    if (!link) {
      setError(t("native.onboarding.notPairingCode"));
      setPhase({ name: "start" });
      return;
    }
    void pair({ secret: link.secret, nodePublic: link.nodePublic, onion: link.onion, lan: link.lan });
  };

  useEffect(() => {
    if (initialLink && usedLink.current !== initialLink && phase.name === "start") {
      usedLink.current = initialLink;
      fromLink(initialLink);
    }
  });

  if (phase.name === "sas") {
    return (
      <SasScreen
        pictures={phase.draft.pending.sas}
        via={phase.draft.pending.route.via}
        hardware={phase.draft.hardware}
        onCancel={() => {
          cancelled.current = true;
          setPhase({ name: "start" });
        }}
      />
    );
  }

  if (phase.name === "scan") {
    return (
      <View style={styles.scan}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (phase.name === "scan") fromLink(data);
          }}
        />
        <View style={styles.scanFooter}>
          <Text style={styles.scanText}>{t("native.onboarding.scanHint")}</Text>
          <Button label={t("common.cancel")} kind="plain" onPress={() => setPhase({ name: "start" })} />
        </View>
      </View>
    );
  }

  const working = phase.name === "working";
  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Text style={ui.title}>{t("native.onboarding.title")}</Text>
      <Text style={ui.subtitle}>
        {t("native.onboarding.introBefore")}<Text style={styles.code}>ob-node pair</Text>{t("native.onboarding.introAfter")}
      </Text>
      <Text style={ui.muted}>{t("native.onboarding.muted")}</Text>
      {phase.name === "ended" ? <Notice text={phase.message} /> : null}
      {error ? <Notice text={error} tone="error" /> : null}
      <Card title={t("native.onboarding.nameTitle")}>
        <TextInput style={ui.input} value={name} onChangeText={setName} maxLength={40} editable={!working} accessibilityLabel={t("native.onboarding.nameTitle")} />
      </Card>
      <Card title={t("native.onboarding.scanTitle")}>
        <Button
          label={t("native.onboarding.scanAction")}
          disabled={working}
          onPress={async () => {
            const granted = permission?.granted || (await requestPermission()).granted;
            if (granted) setPhase({ name: "scan" });
            else setError(t("native.onboarding.cameraDenied"));
          }}
        />
      </Card>
      <Card title={t("native.onboarding.wordsTitle")}>
        <TextInput
          style={[ui.input, styles.words]}
          value={words}
          onChangeText={setWords}
          placeholder={t("native.onboarding.wordsPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          editable={!working}
          accessibilityLabel={t("native.onboarding.wordsAria")}
        />
        <Button
          label={t("native.onboarding.wordsAction")}
          disabled={working || !words.trim()}
          onPress={() => {
            const result = wordsToSecret(words);
            if ("error" in result) setError(result.error);
            else void pair({ secret: result.secret, lan: [] });
          }}
        />
      </Card>
      {working ? <Notice text={`${t(STEPS[phase.step])}${phase.detail ? ` ${phase.detail}` : ""}`} /> : null}
      <Text style={ui.muted}>
        {t("native.onboarding.footer")}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  code: { fontFamily: "Menlo", color: NAVY },
  words: { minHeight: 80, textAlignVertical: "top" },
  scan: { flex: 1, backgroundColor: "#000" },
  scanFooter: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 20, gap: 12, backgroundColor: "rgba(0,0,0,0.55)" },
  scanText: { color: "#fff", fontSize: 16, textAlign: "center" },
});
