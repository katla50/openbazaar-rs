import { useEffect, useRef, useState } from "react";
import { formatNumber } from "../../format";
import { ScrollView, Text } from "react-native";
import * as Clipboard from "expo-clipboard";

import { t } from "../../i18n";
import { bitcoinUri, newWalletAddress } from "../../nodeWallet.ts";
import { Qr } from "../../NativePayments.tsx";
import { collectionValue } from "../../homeNode/replica.ts";
import { sync, useSession } from "../session.ts";
import { Button, Card, formatBtc, Notice, Row, ui } from "../ui.tsx";

type WalletDoc = { network?: string; balance?: Record<string, number>; receiveAddress?: string; lastSync?: number | null; syncError?: string | null };

export function WalletScreen() {
  const session = useSession();
  const wallet = collectionValue(session.replica, "wallet") as WalletDoc | null;
  const error = session.replica.collections.wallet?.error;
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const address = fresh ?? wallet?.receiveAddress ?? null;
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    setMessage(null);
    return () => clearTimeout(copyTimer.current);
  }, [address]);
  const balance = wallet?.balance ?? {};
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("nav.wallet")}</Text>
      {wallet?.network === "testnet4" ? <Notice text={t("native.wallet.testnetNote")} /> : null}
      {error ? <Notice tone="error" text={error.code === "locked" ? t("native.wallet.lockedOnNode") : t("native.wallet.syncFailed", { code: error.code })} /> : null}
      {!wallet ? <Notice text={t("native.wallet.notSynced")} /> : null}
      {wallet ? (
        <Card title={t("native.wallet.balance")}>
          <Row label={t("nativePayments.spendable")} value={formatBtc(balance.spendableSats ?? 0)} />
          <Row label={t("nodePayments.pending")} value={formatBtc(balance.pendingSats ?? 0)} />
          <Row label={t("sendRail.total")} value={formatBtc(balance.totalSats ?? 0)} />
          <Row label={t("native.wallet.chainSync")} value={wallet.lastSync ? new Date(wallet.lastSync * 1000).toLocaleString() : t("native.node.notYet")} />
        </Card>
      ) : null}
      {address ? (
        <Card title={t("native.wallet.receive")}>
          <Qr value={bitcoinUri(address)} />
          <Text selectable style={ui.subtitle}>
            {address}
          </Text>
          <Button label={message ?? t("native.wallet.copyAddress")} kind="plain" onPress={() => void Clipboard.setStringAsync(address).then(() => { setMessage(t("copyAddress.copied")); clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setMessage(null), 2000); }, () => setMessage(t("native.wallet.copyFailed")))} />
          <Button
            label={t("nodePayments.newAddress")}
            kind="plain"
            busy={busy}
            onPress={async () => {
              setBusy(true);
              try {
                setFresh((await newWalletAddress()).address);
                void sync();
              } catch (err) {
                setMessage(err instanceof Error ? err.message : t("native.wallet.noNewAddress"));
              } finally {
                setBusy(false);
              }
            }}
          />
        </Card>
      ) : null}
      <Text style={ui.muted}>{t("native.wallet.payingNote")}</Text>
    </ScrollView>
  );
}
