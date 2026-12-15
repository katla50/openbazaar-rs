import { useEffect, useMemo, useState } from "react";
import { formatNumber } from "../format";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";

import { t } from "../i18n";
import { placeDisplayName } from "../countries";
import { orderStatusText } from "../orderStatus.ts";
import type { ListingHeader } from "../catalog.ts";
import {
  buildOfflineDisputeBundle,
  type LightOrderRecord,
  type OfflineDisputePayload,
} from "../buyerLight/contracts.ts";
import {
  confirmLightOrderComplete,
  fetchVerifiedStore,
  pullLightOrderStatus,
  sendLightOrderMessage,
  submitLightOrder,
  type VerifiedPublicStore,
} from "../buyerLight/client.ts";
import {
  buyerSeedFromPhrase,
  DEFAULT_BUYER_NETWORK,
  derivePayoutAddress,
  generateBuyerPhrase,
  isValidBuyerPhrase,
  normalizeBuyerPhrase,
  type BuyerSeed,
} from "../buyerLight/keys.ts";
import { Qr } from "../NativePayments.tsx";
import { nativeBuyerLightStore, nativeLightFetcher } from "./buyerLightStorage.ts";
import { ago, Button, Card, formatBtc, LINE, MUTED, NAVY, Notice, Row, SOFT, ui } from "./ui.tsx";

type LightTab = "shop" | "orders" | "seed";

/**
 * Signed-app-code buyer-only light mode (native app only; web/Tor Browser
 * stays strictly browse-only).
 *
 * Lets a buyer without a home node or 24/7 Tor mailbox:
 * 1. Create or restore a standard 12-word BIP-39 recovery seed.
 * 2. Open and cryptographically verify a seller's signed store & listings.
 * 3. Place pull-mode orders, fund via QR/BIP-21 from any external wallet,
 *    and pull sealed order/tracking/chat/return updates on demand.
 * 4. Retain signed contracts locally to build a direct-to-moderator dispute
 *    even if the seller disappears offline.
 */
export function BuyerLightApp({ onPairHomeNode }: { onPairHomeNode: () => void }) {
  if (Platform.OS === "web") {
    return (
      <ScrollView contentContainerStyle={ui.screen}>
        <Notice text={t("native.buyerLight.webOnly")} tone="error" />
      </ScrollView>
    );
  }

  const [phrase, setPhrase] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [orders, setOrders] = useState<LightOrderRecord[]>([]);
  const [tab, setTab] = useState<LightTab>("shop");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([nativeBuyerLightStore.loadPhrase(), nativeBuyerLightStore.loadOrders()]).then(
      ([savedPhrase, savedOrders]) => {
        setPhrase(savedPhrase && isValidBuyerPhrase(savedPhrase) ? savedPhrase : null);
        setOrders(savedOrders);
        setBooting(false);
      },
    );
  }, []);

  const seed = useMemo<BuyerSeed | null>(() => {
    if (!phrase) return null;
    try {
      return buyerSeedFromPhrase(phrase, DEFAULT_BUYER_NETWORK);
    } catch {
      return null;
    }
  }, [phrase]);

  const persistOrders = async (next: LightOrderRecord[]) => {
    setOrders(next);
    await nativeBuyerLightStore.saveOrders(next);
  };

  const upsertOrder = async (record: LightOrderRecord) => {
    const next = [record, ...orders.filter((item) => item.id !== record.id)];
    await persistOrders(next);
  };

  if (booting) {
    return (
      <View style={styles.center}>
        <Text style={ui.muted}>{t("native.buyerLight.loading")}</Text>
      </View>
    );
  }

  if (!seed || !phrase) {
    return (
      <SeedSetup
        onReady={async (chosen) => {
          const clean = normalizeBuyerPhrase(chosen);
          await nativeBuyerLightStore.savePhrase(clean);
          setPhrase(clean);
        }}
        onPairHomeNode={onPairHomeNode}
      />
    );
  }

  const selectedOrder = selectedOrderId ? orders.find((item) => item.id === selectedOrderId) ?? null : null;

  return (
    <View style={styles.fill}>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>
          {t("native.buyerLight.banner", { network: seed.network === "testnet4" ? t("native.buyerLight.testnet4") : t("nodePayments.mainnet") })}
        </Text>
      </View>
      <View style={styles.navBar}>
        {(
          [
            ["shop", t("native.tabs.shop")],
            ["orders", t("native.buyerLight.ordersCount", { count: orders.length })],
            ["seed", t("native.buyerLight.recoverySeed")],
          ] as const
        ).map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            onPress={() => {
              setTab(id);
              setSelectedOrderId(null);
            }}
            style={[styles.navTab, tab === id && styles.navTabOn]}
          >
            <Text style={[styles.navTabText, tab === id && styles.navTabTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.fill}>
        {tab === "shop" ? (
          <LightShopView
            seed={seed}
            onOrderPlaced={async (order) => {
              await upsertOrder(order);
              setSelectedOrderId(order.id);
              setTab("orders");
            }}
          />
        ) : tab === "orders" ? (
          selectedOrder ? (
            <LightOrderDetail
              order={selectedOrder}
              seed={seed}
              onUpdated={upsertOrder}
              onBack={() => setSelectedOrderId(null)}
            />
          ) : (
            <LightOrdersList orders={orders} onSelect={(id) => setSelectedOrderId(id)} />
          )
        ) : (
          <SeedBackupView
            phrase={phrase}
            seed={seed}
            onPairHomeNode={onPairHomeNode}
            onReset={async () => {
              await nativeBuyerLightStore.clearAll();
              setPhrase(null);
              setOrders([]);
            }}
          />
        )}
      </View>
    </View>
  );
}

function SeedSetup({ onReady, onPairHomeNode }: { onReady: (phrase: string) => Promise<void>; onPairHomeNode: () => void }) {
  const [mode, setMode] = useState<"choose" | "create" | "restore">("choose");
  const [generated, setGenerated] = useState<string>("");
  const [backedUp, setBackedUp] = useState(false);
  const [restoreText, setRestoreText] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (mode === "create") {
    const words = generated.split(" ");
    return (
      <ScrollView contentContainerStyle={ui.screen}>
        <Text style={ui.title}>{t("native.buyerLight.writeWordsTitle")}</Text>
        <Text style={ui.subtitle}>
          {t("native.buyerLight.writeWordsBody")}
        </Text>
        <Card title={t("native.buyerLight.phraseCard")}>
          <View style={styles.wordGrid}>
            {words.map((word, index) => (
              <Text key={`${index}-${word}`} style={styles.wordChip} selectable>
                {index + 1}. {word}
              </Text>
            ))}
          </View>
        </Card>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: backedUp }}
          onPress={() => setBackedUp((v) => !v)}
          style={styles.checkRow}
        >
          <View style={[styles.checkbox, backedUp && styles.checkboxOn]} />
          <Text style={ui.subtitle}>{t("native.buyerLight.wroteWords")}</Text>
        </Pressable>
        <Button label={t("native.buyerLight.continue")} disabled={!backedUp} onPress={() => void onReady(generated)} />
        <Button label={t("sendDialog.back")} kind="plain" onPress={() => setMode("choose")} />
      </ScrollView>
    );
  }

  if (mode === "restore") {
    return (
      <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
        <Text style={ui.title}>{t("native.buyerLight.restoreTitle")}</Text>
        <Text style={ui.subtitle}>
          {t("native.buyerLight.restoreBody")}
        </Text>
        {error ? <Notice text={error} tone="error" /> : null}
        <TextInput
          style={[ui.input, styles.multiline]}
          value={restoreText}
          onChangeText={setRestoreText}
          placeholder={t("native.buyerLight.restorePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          accessibilityLabel={t("native.buyerLight.restoreAria")}
        />
        <Button
          label={t("native.buyerLight.restoreKeys")}
          disabled={!restoreText.trim()}
          onPress={() => {
            if (!isValidBuyerPhrase(restoreText)) {
              setError(t("native.buyerLight.invalidPhrase"));
              return;
            }
            setError(null);
            void onReady(restoreText);
          }}
        />
        <Button label={t("sendDialog.back")} kind="plain" onPress={() => setMode("choose")} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("native.buyerLight.buyTitle")}</Text>
      <Text style={ui.subtitle}>
        {t("native.buyerLight.buyBody")}
      </Text>
      <Card title={t("native.buyerLight.seedCard")}>
        <Text style={ui.muted}>
          {t("native.buyerLight.seedNote")}
        </Text>
        <Button
          label={t("native.buyerLight.createSeed")}
          onPress={() => {
            setGenerated(generateBuyerPhrase());
            setBackedUp(false);
            setMode("create");
          }}
        />
        <Button label={t("native.buyerLight.restoreSeed")} kind="plain" onPress={() => setMode("restore")} />
      </Card>
      <Button label={t("native.buyerLight.pairHomeInstead")} kind="plain" onPress={onPairHomeNode} />
    </ScrollView>
  );
}

function LightShopView({
  seed,
  onOrderPlaced,
}: {
  seed: BuyerSeed;
  onOrderPlaced: (order: LightOrderRecord) => Promise<void>;
}) {
  const [urlDraft, setUrlDraft] = useState("");
  const [store, setStore] = useState<VerifiedPublicStore | null>(null);
  const [selected, setSelected] = useState<ListingHeader | null>(null);
  const [quantityText, setQuantityText] = useState("1");
  const [shipTo, setShipTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openStore = async () => {
    if (!urlDraft.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const verified = await fetchVerifiedStore(urlDraft, nativeLightFetcher);
      setStore(verified);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.buyerLight.openFailed"));
    } finally {
      setBusy(false);
    }
  };

  const placeOrder = async () => {
    if (!store || !selected || busy) return;
    const quantity = Number.parseInt(quantityText, 10);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      setError(t("native.buyerLight.quantityInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const record = await submitLightOrder({
        seed,
        store,
        listing: selected,
        quantity,
        shipTo,
        settlement: "direct",
        rail: "btc",
        fetcher: nativeLightFetcher,
      });
      await onOrderPlaced(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.buyerLight.placeFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (store && selected) {
    return (
      <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
        <Button label={t("native.buyerLight.backToListings")} kind="plain" onPress={() => setSelected(null)} />
        <Text style={ui.title}>{selected.title}</Text>
        <Text style={ui.muted}>
          {selected.seller} · {formatNumber(selected.priceSats)} sats ({formatBtc(selected.priceSats)})
        </Text>
        {selected.description ? <Text style={ui.subtitle}>{selected.description}</Text> : null}
        <Card title={t("native.buyerLight.checkoutTitle")}>
          <Text style={ui.muted}>
            {t("native.buyerLight.checkoutNote")}
          </Text>
          <Text style={ui.rowLabel}>{t("bag.quantity")}</Text>
          <TextInput
            style={ui.input}
            value={quantityText}
            onChangeText={setQuantityText}
            keyboardType="number-pad"
            accessibilityLabel={t("bag.quantity")}
          />
          <Text style={ui.rowLabel}>{selected.kind === "physical" ? t("torCheckout.shippingAddress") : t("torCheckout.deliveryNote")}</Text>
          <TextInput
            style={[ui.input, styles.multiline]}
            value={shipTo}
            onChangeText={setShipTo}
            multiline
            placeholder={selected.kind === "physical" ? t("torCheckout.shippingPlaceholder") : t("torCheckout.deliveryPlaceholder")}
            accessibilityLabel={selected.kind === "physical" ? t("torCheckout.shippingAddress") : t("torCheckout.deliveryNote")}
          />
          {error ? <Notice text={error} tone="error" /> : null}
          <Button label={t("native.buyerLight.sealOrder")} busy={busy} onPress={() => void placeOrder()} />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Card title={t("native.buyerLight.openStoreTitle")}>
        <Text style={ui.muted}>
          {t("native.buyerLight.openStoreNote")}
        </Text>
        <TextInput
          style={ui.input}
          value={urlDraft}
          onChangeText={setUrlDraft}
          placeholder={t("native.buyerLight.openStorePlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t("directBrowse.storeAddress")}
        />
        {error ? <Notice text={error} tone="error" /> : null}
        <Button label={t("native.buyerLight.openStoreAction")} busy={busy} disabled={!urlDraft.trim()} onPress={() => void openStore()} />
      </Card>
      {store ? (
        <Card title={t("native.buyerLight.verifiedListings", { name: store.catalog.store.name, count: store.catalog.listings.length })}>
          {store.catalog.listings.length === 0 ? (
            <Text style={ui.muted}>{t("native.buyerLight.noVerified")}</Text>
          ) : (
            store.catalog.listings.map((item) => (
              <Pressable
                key={item.hash}
                accessibilityRole="button"
                onPress={() => {
                  setSelected(item);
                  setQuantityText("1");
                  setError(null);
                }}
                style={styles.listingRow}
              >
                <Text style={styles.listingTitle}>{item.title}</Text>
                <Text style={ui.muted}>
                  {formatNumber(item.priceSats)} sats · {item.kind === "digital" ? t("native.buyerLight.digital") : t("native.buyerLight.shipsFrom", { place: placeDisplayName(item.shipFrom) })}
                </Text>
              </Pressable>
            ))
          )}
        </Card>
      ) : null}
    </ScrollView>
  );
}

function LightOrdersList({ orders, onSelect }: { orders: LightOrderRecord[]; onSelect: (id: string) => void }) {
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("native.buyerLight.localOrders")}</Text>
      {orders.length === 0 ? (
        <Text style={ui.muted}>{t("native.buyerLight.localOrdersEmpty")}</Text>
      ) : (
        orders.map((order) => (
          <Pressable key={order.id} accessibilityRole="button" onPress={() => onSelect(order.id)} style={styles.orderCard}>
            <Text style={styles.listingTitle}>{order.sellerName}</Text>
            <Text style={ui.subtitle}>
              {order.quantity} × {order.title}
            </Text>
            <Row label={t("native.buyerLight.status")} value={orderStatusText(order.status)} />
            <Row label={t("sendRail.total")} value={`${formatNumber(order.totalSats)} sats`} />
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

function LightOrderDetail({
  order,
  seed,
  onUpdated,
  onBack,
}: {
  order: LightOrderRecord;
  seed: BuyerSeed;
  onUpdated: (order: LightOrderRecord) => Promise<void>;
  onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [chatDraft, setChatDraft] = useState("");
  const [disputeMemo, setDisputeMemo] = useState("");
  const [disputeBundle, setDisputeBundle] = useState<OfflineDisputePayload | null>(null);

  const copyValue = async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1800);
  };

  const pullStatus = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await pullLightOrderStatus(order, seed, nativeLightFetcher);
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.buyerLight.pullStatusFailed"));
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!chatDraft.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await sendLightOrderMessage(order, seed, chatDraft, nativeLightFetcher);
      setChatDraft("");
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.buyerLight.sendMessageFailed"));
    } finally {
      setBusy(false);
    }
  };

  const confirmArrival = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await confirmLightOrderComplete(order, seed, nativeLightFetcher);
      await onUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("native.buyerLight.confirmFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={ui.screen} keyboardShouldPersistTaps="handled">
      <Button label={t("native.buyerLight.backToOrders")} kind="plain" onPress={onBack} />
      <Text style={ui.title}>{order.sellerName}</Text>
      <Text style={ui.subtitle}>
        {order.quantity} × {order.title}
      </Text>
      {error ? <Notice text={error} tone="error" /> : null}
      {order.declinedReason ? <Notice text={order.declinedReason} tone="error" /> : null}

      <Card title={t("native.buyerLight.orderStatusTitle")}>
        <Row label={t("native.buyerLight.status")} value={orderStatusText(order.status)} />
        <Row label={t("sendRail.total")} value={`${formatNumber(order.totalSats)} sats (${formatBtc(order.totalSats)})`} />
        <Row label={t("nodePayments.received")} value={t("native.buyerLight.receivedValue", { sats: formatNumber(order.receivedSats), confs: order.confirmations })} />
        <Row label={t("native.buyerLight.lastPulled")} value={ago(order.lastPulledAt)} />
        <Button label={t("native.buyerLight.refreshStatus")} busy={busy} onPress={() => void pullStatus()} />
        {order.status === "Shipped" ? (
          <Button label={t("remoteOrder.confirmArrived")} kind="plain" busy={busy} onPress={() => void confirmArrival()} />
        ) : null}
      </Card>

      {order.paymentAddress && order.paymentUri ? (
        <Card title={t("native.buyerLight.payExternal")}>
          <Text style={ui.muted}>
            {t("native.buyerLight.payNote", { network: order.network })}
          </Text>
          <Qr value={order.paymentUri} />
          <Row label={t("walletLock.address")} value={order.paymentAddress} />
          <Button
            label={copied === "address" ? t("native.buyerLight.copiedAddress") : t("sales.copyPayment")}
            kind="plain"
            onPress={() => void copyValue("address", order.paymentAddress!)}
          />
          <Button
            label={copied === "uri" ? t("native.buyerLight.copiedUri") : t("native.buyerLight.copyUri")}
            kind="plain"
            onPress={() => void copyValue("uri", order.paymentUri!)}
          />
        </Card>
      ) : null}

      {order.fulfillment ? (
        <Card title={order.fulfillment.content ? t("bag.digitalDelivery") : t("torOrderDetail.shipment")}>
          {order.fulfillment.carrier ? <Row label={t("sales.carrier")} value={order.fulfillment.carrier} /> : null}
          {order.fulfillment.tracking ? <Row label={t("native.buyerLight.tracking")} value={order.fulfillment.tracking} /> : null}
          {order.trackingStatus ? <Row label={t("native.buyerLight.trackingStatus")} value={order.trackingStatus} /> : null}
          {order.fulfillment.note ? <Text style={ui.subtitle}>{order.fulfillment.note}</Text> : null}
          {order.fulfillment.content ? <Text style={ui.subtitle} selectable>{order.fulfillment.content}</Text> : null}
        </Card>
      ) : null}

      <Card title={t("messageThread.title")}>
        {order.messages.length === 0 ? (
          <Text style={ui.muted}>{t("classifieds.noMessages")}</Text>
        ) : (
          order.messages.map((msg) => (
            <View key={msg.id} style={styles.messageRow}>
              <Text style={ui.rowLabel}>{msg.from === "buyer" ? t("native.buyerLight.you") : order.sellerName}</Text>
              <Text style={ui.subtitle}>{msg.text}</Text>
            </View>
          ))
        )}
        <TextInput
          style={ui.input}
          value={chatDraft}
          onChangeText={setChatDraft}
          placeholder={t("torOrderDetail.messageSellerPlaceholder")}
          accessibilityLabel={t("torOrderDetail.messageSeller")}
        />
        <Button label={t("torOrderDetail.sendMessage")} kind="plain" busy={busy} disabled={!chatDraft.trim()} onPress={() => void sendMessage()} />
      </Card>

      <Card title={t("native.buyerLight.contractTitle")}>
        <Text style={ui.muted}>
          {t("native.buyerLight.contractNote")}
        </Text>
        <Row label={t("native.buyerLight.storeKey")} value={`${order.storeId.slice(0, 16)}…`} />
        <Row label={t("native.buyerLight.dropId")} value={order.dropIdHex} />
        {order.escrow ? (
          <>
            <Text style={ui.rowLabel}>{t("native.buyerLight.offlineDispute")}</Text>
            <TextInput
              style={[ui.input, styles.multiline]}
              value={disputeMemo}
              onChangeText={setDisputeMemo}
              multiline
              placeholder={t("native.buyerLight.disputePlaceholder")}
              accessibilityLabel={t("native.buyerLight.disputeMemo")}
            />
            <Button
              label={t("native.buyerLight.buildDispute")}
              disabled={!disputeMemo.trim()}
              onPress={() => {
                try {
                  setError(null);
                  setDisputeBundle(buildOfflineDisputeBundle(order, seed, disputeMemo));
                } catch (err) {
                  setError(err instanceof Error ? err.message : t("native.buyerLight.buildDisputeFailed"));
                }
              }}
            />
            {disputeBundle ? (
              <Notice
                text={t("native.buyerLight.disputeSigned", { url: disputeBundle.moderatorUrl, address: disputeBundle.verifiedFundingAddress })}
              />
            ) : null}
          </>
        ) : null}
      </Card>
    </ScrollView>
  );
}

function SeedBackupView({
  phrase,
  seed,
  onPairHomeNode,
  onReset,
}: {
  phrase: string;
  seed: BuyerSeed;
  onPairHomeNode: () => void;
  onReset: () => Promise<void>;
}) {
  const [reveal, setReveal] = useState(false);
  const payout0 = useMemo(() => derivePayoutAddress(seed, 0), [seed]);
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{t("native.buyerLight.recoverySeed")}</Text>
      <Card title={t("native.buyerLight.identityCard")}>
        <Row label={t("walletLock.network")} value={seed.network} />
        <Row label={t("native.buyerLight.firstTaproot")} value={payout0} />
        <Text style={ui.muted}>
          {t("native.buyerLight.seedNote2")}
        </Text>
        {reveal ? (
          <Text style={styles.seedReveal} selectable>
            {phrase}
          </Text>
        ) : null}
        <Button label={reveal ? t("native.buyerLight.hideWords") : t("native.buyerLight.revealWords")} kind="plain" onPress={() => setReveal((v) => !v)} />
      </Card>
      <Button label={t("native.buyerLight.pairHome")} kind="plain" onPress={onPairHomeNode} />
      <Button label={t("native.buyerLight.resetSeed")} kind="danger" onPress={() => void onReset()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  banner: { backgroundColor: "#fff0c9", paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: LINE },
  bannerText: { color: "#714b0a", fontSize: 13, fontWeight: "600" },
  navBar: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, backgroundColor: "#fff" },
  navTab: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  navTabOn: { borderBottomWidth: 2, borderBottomColor: NAVY },
  navTabText: { fontSize: 14, fontWeight: "600", color: MUTED },
  navTabTextOn: { color: NAVY },
  wordGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  wordChip: { backgroundColor: SOFT, color: NAVY, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, fontSize: 15, fontWeight: "600" },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: MUTED },
  checkboxOn: { backgroundColor: NAVY, borderColor: NAVY },
  multiline: { minHeight: 88, textAlignVertical: "top" },
  listingRow: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: LINE, gap: 4 },
  listingTitle: { fontSize: 17, fontWeight: "600", color: NAVY },
  orderCard: { backgroundColor: "#fff", borderRadius: 12, padding: 16, borderWidth: 1, borderColor: LINE, gap: 8 },
  messageRow: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: LINE, gap: 2 },
  seedReveal: { fontFamily: "Menlo", fontSize: 15, lineHeight: 24, color: NAVY, backgroundColor: SOFT, padding: 12, borderRadius: 8 },
});
