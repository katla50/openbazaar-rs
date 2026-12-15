import { useState } from "react";
import { ScrollView, Text, TextInput } from "react-native";

import { t } from "../../i18n";
import { collectionValue } from "../../homeNode/replica.ts";
import { lockWallet, passphraseError, unlockWallet } from "../../walletLock.ts";
import { torStatus } from "../channels.ts";
import { sync, useSession } from "../session.ts";
import { ago, Button, Card, Notice, Row, ui } from "../ui.tsx";
import { Disputes } from "./Disputes.tsx";
import { backupPending, WalletSetup } from "./WalletSetup.tsx";

export function NodeScreen() {
  const session = useSession();
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const network = collectionValue(session.replica, "network") as Record<string, unknown> | null;
  const lock = collectionValue(session.replica, "lock") as Record<string, unknown> | null;
  const node = session.replica.node ?? {};
  const version = (node.version && typeof node.version === "object" ? node.version : {}) as Record<string, unknown>;
  const tor = torStatus();
  const link = session.pairing?.link;

  const act = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setPassphrase("");
      await sync();
    } catch (err) {
      setMessage(passphraseError(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Text style={ui.title}>{t("native.node.title")}</Text>
      <Card title={t("native.node.connection")}>
        <Row label={t("native.node.reachedOver")} value={session.via === "lan" ? t("native.node.homeWifi") : session.via === "tor" ? "Tor" : t("native.node.notYet")} />
        <Row label="Tor" value={tor.state === "ready" ? t("native.node.torReady") : `${tor.state} ${Math.round(tor.progress * 100)}%`} />
        <Row label={t("native.node.lastSync")} value={session.lastSyncAt ? ago(Math.floor(session.lastSyncAt / 1000)) : t("native.ago.never")} />
        <Row label={t("native.node.address")} value={link ? `${link.onion.slice(0, 8)}…${link.onion.slice(-6)}.onion` : ""} />
        <Row label={t("native.node.nodeId")} value={link?.nodeId.slice(0, 16) ?? ""} />
        {typeof version.version === "string" ? <Row label={t("native.node.version")} value={String(version.version)} /> : null}
      </Card>
      <Card title={t("native.node.bitcoinNetwork")}>
        <Row label={t("native.node.network")} value={String(network?.network ?? t("native.node.unknown"))} />
        <Row label={t("native.node.confirmations")} value={String(network?.confirmations ?? "–")} />
        <Row label={t("native.node.lightning")} value={String(network?.lightning ?? "–")} />
      </Card>
      {lock?.state === "setup" || backupPending() ? <WalletSetup minChars={typeof lock?.minPassphraseChars === "number" ? lock.minPassphraseChars : 8} onChange={() => void sync()} /> : null}
      <Card title={t("native.node.walletLock")}>
        <Row label={t("native.node.state")} value={lock?.state === "setup" ? t("native.node.notSetup") : String(lock?.state ?? t("native.node.unknown"))} />
        {message ? <Notice tone="error" text={message} /> : null}
        {lock?.state === "locked" ? (
          <>
            <TextInput style={ui.input} value={passphrase} onChangeText={setPassphrase} secureTextEntry placeholder={t("walletLock.passphraseLabel")} accessibilityLabel={t("walletLock.passphraseLabel")} />
            <Button label={t("native.node.unlockWallet")} busy={busy} disabled={!passphrase} onPress={() => void act(() => unlockWallet(passphrase), t("native.node.unlockFailed"))} />
          </>
        ) : null}
        {lock?.state === "unlocked" ? <Button label={t("native.node.lockNow")} kind="plain" busy={busy} onPress={() => void act(lockWallet, t("native.node.lockFailed"))} /> : null}
        <Text style={ui.muted}>{t("native.node.lockNote")}</Text>
      </Card>
      {network?.moderates === true ? <Disputes unlocked={lock?.state === "unlocked"} /> : null}
    </ScrollView>
  );
}
