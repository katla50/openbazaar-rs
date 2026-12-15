import { useCallback, useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";

import { t } from "../../i18n";
import { canDecide, caseFeeText, denyDispute, disputeState, fetchDisputes, partyName, ruleDispute, type Dispute } from "../../moderator.ts";
import { isLocked } from "../../walletLock.ts";
import { Button, Card, Notice, Row, ui } from "../ui.tsx";

const shortId = (text: string) => (text.length > 20 ? `${text.slice(0, 8)}…${text.slice(-6)}` : text);
const keyOf = (dispute: Dispute) => `${dispute.id}-${dispute.favors}`;
const failure = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** A moderator node's desk: the dispute letters it has checked, and the operator's ruling on each. */
export function Disputes({ unlocked }: { unlocked: boolean }) {
  const [disputes, setDisputes] = useState<Dispute[] | null>(null);
  const [ruling, setRuling] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDisputes(await fetchDisputes());
    } catch (err) {
      setMessage(failure(err, t("native.disputes.readFailed")));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const decide = async (dispute: Dispute, deny: boolean) => {
    setRuling(keyOf(dispute));
    setMessage(null);
    try {
      await (deny ? denyDispute : ruleDispute)(dispute);
    } catch (err) {
      setMessage(isLocked(err) ? t("native.disputes.lockedDecide") : failure(err, deny ? t("native.disputes.denialFailed") : t("native.disputes.rulingFailed")));
    }
    await load();
    setRuling(null);
  };
  const confirm = (dispute: Dispute) => {
    const party = partyName(dispute.favors);
    const effect = dispute.favors === "buyer" ? t("native.disputes.buyerEffect") : t("native.disputes.sellerEffect");
    Alert.alert(t("native.disputes.confirmTitle", { party }), t("native.disputes.confirmBody", { effect }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("native.disputes.ruleFor", { party }), style: "destructive", onPress: () => void decide(dispute, false) },
    ]);
  };
  const confirmDenial = (dispute: Dispute) => {
    Alert.alert(t("native.disputes.denyTitle", { party: partyName(dispute.favors) }), t("native.disputes.denyBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("native.disputes.deny"), style: "destructive", onPress: () => void decide(dispute, true) },
    ]);
  };

  return (
    <Card title={t("native.disputes.title")}>
      <Text style={ui.muted}>{t("native.disputes.intro")}</Text>
      {message ? <Notice tone="error" text={message} /> : null}
      {disputes && !disputes.length ? <Notice text={t("native.disputes.empty")} /> : null}
      {disputes?.map(dispute => (
        <DisputeItem key={keyOf(dispute)} dispute={dispute} all={disputes} unlocked={unlocked} busy={ruling === keyOf(dispute)} onRule={() => confirm(dispute)} onDeny={() => confirmDenial(dispute)} />
      ))}
      {disputes?.some(dispute => disputeState(dispute, disputes) === "open") && !unlocked ? <Text style={ui.muted}>{t("native.disputes.unlockToRule")}</Text> : null}
      <Button label={t("native.disputes.checkNew")} kind="plain" onPress={() => void load()} />
    </Card>
  );
}

function DisputeItem({ dispute, all, unlocked, busy, onRule, onDeny }: { dispute: Dispute; all: Dispute[]; unlocked: boolean; busy: boolean; onRule: () => void; onDeny: () => void }) {
  const party = partyName(dispute.favors);
  const state = disputeState(dispute, all);
  return (
    <View style={{ gap: 10 }}>
      <Text style={ui.cardTitle}>{dispute.favors === "buyer" ? t("native.disputes.buyerAsks") : t("native.disputes.sellerAsks")}</Text>
      <Text style={ui.subtitle} selectable>
        {dispute.memo || t("native.disputes.noMessage")}
      </Text>
      <Row label={t("native.disputes.rowEscrow")} value={shortId(dispute.id)} />
      <Row label={t("native.disputes.rowFunding")} value={shortId(dispute.outpoint)} />
      <Row label={t("native.disputes.rowBlock")} value={String(dispute.receivedHeight)} />
      {dispute.fee ? <Row label={t("native.disputes.rowFee")} value={caseFeeText(dispute.fee)} /> : null}
      {state === "granted" ? <Notice text={t("native.disputes.ruledFor", { party })} /> : null}
      {state === "denied" ? <Notice text={t("native.disputes.deniedFinal")} /> : null}
      {state === "lost" ? <Notice text={t("native.disputes.closed")} /> : null}
      {state === "recused" ? <Notice text={t("native.disputes.recused")} /> : null}
      {state === "open" && !canDecide(dispute) ? <Text style={ui.muted}>{t("native.disputes.waitingFee", { party })}</Text> : null}
      {state === "open" && canDecide(dispute) ? <Button label={t("native.disputes.ruleFor", { party })} busy={busy} disabled={!unlocked} onPress={onRule} /> : null}
      {state === "open" && canDecide(dispute) && dispute.fee ? <Button label={t("native.disputes.denyLetter")} kind="plain" busy={busy} disabled={!unlocked} onPress={onDeny} /> : null}
    </View>
  );
}
