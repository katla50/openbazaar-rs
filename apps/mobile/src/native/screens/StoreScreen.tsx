import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { t } from "../../i18n";
import { parseCatalog, type ContentRating, type ListingHeader, type ShopCatalog } from "../../catalog.ts";
import { collectionValue } from "../../homeNode/replica.ts";
import { purchaseTerms, type AvailabilityDraft } from "../../commerceDraft.ts";
import { couponDraft, type CouponForm } from "../../couponDraft.ts";
import { bulkEditListings, displayNameError, fetchCoupons, saveCoupon, fetchDrafts, updateProfile, type SavedDraft, type StoreCoupon } from "../../seller.ts";
import { isLocked, passphraseError, unlockWallet } from "../../walletLock.ts";
import { ListingPhoto } from "../ListingPhoto.tsx";
import { dismissRefused, queueEdit, sync, useSession } from "../session.ts";
import { Button, Card, formatBtc, LINE, MUTED, NAVY, Notice, Row, SOFT, ui } from "../ui.tsx";
import { ListingEdit } from "./ListingEdit.tsx";

const RATINGS: Exclude<ContentRating, "unrated">[] = ["general", "sensitive", "adult"];

function useCatalog(): { catalog: ShopCatalog | null; error: string | null } {
  const { replica } = useSession();
  return useMemo(() => {
    const value = collectionValue(replica, "catalog");
    if (!value) return { catalog: null, error: null };
    try {
      return { catalog: parseCatalog(value), error: null };
    } catch (err) {
      return { catalog: null, error: err instanceof Error ? err.message : t("native.store.catalogReadFailed") };
    }
  }, [replica]);
}

function Listing({ listing, queued, canEdit, ownWithoutId, onRate, onEdit }: { listing: ListingHeader; queued: boolean; canEdit: boolean; ownWithoutId: boolean; onRate: (rating: Exclude<ContentRating, "unrated">) => void; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.listing}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={styles.listingHead}>
        <ListingPhoto hash={listing.images[0]} title={listing.title} style={styles.thumb} />
        <View style={styles.listingText}>
          <Text style={styles.listingTitle}>{listing.title}</Text>
          <Text style={ui.muted}>
            {formatBtc(listing.priceSats)} · {t("native.store.inStockCount", { count: listing.stock })} · {t(`listingEditor.rating.${listing.contentRating}`)}
            {queued ? t("native.store.changeWaiting") : ""}
          </Text>
        </View>
        <Text style={styles.chevron}>{open ? "–" : "+"}</Text>
      </Pressable>
      {open ? (
        <View style={styles.rating}>
          <Text style={ui.muted}>{t("native.store.contentRatingNote")}</Text>
          <View style={styles.choices}>
            {RATINGS.map(rating => (
              <Pressable key={rating} accessibilityRole="button" onPress={() => onRate(rating)} style={[styles.choice, listing.contentRating === rating && styles.choiceOn]}>
                <Text style={[styles.choiceText, listing.contentRating === rating && styles.choiceTextOn]}>{t(`listingEditor.rating.${rating}`)}</Text>
              </Pressable>
            ))}
          </View>
          {canEdit ? <Button label={t("native.listingEdit.editTitle")} kind="plain" onPress={onEdit} /> : null}
          {ownWithoutId ? <Text style={ui.muted}>{t("native.store.noStableId")}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

function CouponEditor({ onDone }: { onDone: () => void }) {
  const [coupons, setCoupons] = useState<StoreCoupon[]>([]);
  const [form, setForm] = useState<CouponForm>({ code: "", kind: "percent", amount: "", currency: "USD", minSubtotal: "", startsOn: "", endsOn: "", maxUses: "", listings: [] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  useEffect(() => {
    void fetchCoupons().then(setCoupons).catch(() => setCoupons([]));
  }, []);
  async function save() {
    const body = couponDraft(form);
    if (typeof body === "string") {
      setError(body);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (needsUnlock) {
        await unlockWallet(passphrase);
        setPassphrase("");
        setNeedsUnlock(false);
      }
      await saveCoupon(body);
      setCoupons(await fetchCoupons());
      setForm({ code: "", kind: "percent", amount: "", currency: "USD", minSubtotal: "", startsOn: "", endsOn: "", maxUses: "", listings: [] });
      onDone();
    } catch (err) {
      if (isLocked(err)) {
        setNeedsUnlock(true);
        setError(t("native.store.unlockCoupon"));
      } else setError(passphraseError(err, t("native.store.couponFailed")));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={t("nav.coupons")}>
      <Text style={ui.muted}>{t("native.store.couponNote")}</Text>
      <TextInput accessibilityLabel={t("native.store.couponCode")} value={form.code} onChangeText={code => setForm({ ...form, code })} autoCapitalize="characters" maxLength={24} placeholder={t("coupons.codePlaceholder")} style={ui.input} />
      <View style={styles.choices}>
        <Pressable accessibilityRole="button" onPress={() => setForm({ ...form, kind: "percent" })} style={[styles.choice, form.kind === "percent" && styles.choiceOn]}>
          <Text style={[styles.choiceText, form.kind === "percent" && styles.choiceTextOn]}>{t("native.store.percent")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setForm({ ...form, kind: "fixed" })} style={[styles.choice, form.kind === "fixed" && styles.choiceOn]}>
          <Text style={[styles.choiceText, form.kind === "fixed" && styles.choiceTextOn]}>{t("native.store.fixed")}</Text>
        </Pressable>
      </View>
      <TextInput accessibilityLabel={form.kind === "percent" ? t("native.store.basisPoints") : t("native.store.amount")} value={form.amount} onChangeText={amount => setForm({ ...form, amount })} keyboardType="number-pad" placeholder={form.kind === "percent" ? "1000" : "500"} style={ui.input} />
      <TextInput accessibilityLabel={t("coupons.currency")} value={form.currency} onChangeText={currency => setForm({ ...form, currency })} autoCapitalize="characters" maxLength={3} style={ui.input} />
      <TextInput accessibilityLabel={t("coupons.starts")} value={form.startsOn} onChangeText={startsOn => setForm({ ...form, startsOn })} placeholder="YYYY-MM-DD" style={ui.input} />
      <TextInput accessibilityLabel={t("coupons.ends")} value={form.endsOn} onChangeText={endsOn => setForm({ ...form, endsOn })} placeholder="YYYY-MM-DD" style={ui.input} />
      {needsUnlock ? <TextInput accessibilityLabel={t("walletLock.passphraseLabel")} value={passphrase} onChangeText={setPassphrase} secureTextEntry autoCapitalize="none" style={ui.input} /> : null}
      {error ? <Notice tone="error" text={error} /> : null}
      <Button label={busy ? t("storeSetup.signing") : t("native.store.signCoupon")} busy={busy} onPress={() => void save()} />
      {coupons.map(coupon => (
        <Text key={coupon.code} style={ui.muted}>{coupon.code} · {coupon.percentBps != null ? `${coupon.percentBps} bps` : coupon.fixed} {coupon.currency}</Text>
      ))}
    </Card>
  );
}

function BulkEdit({ listings, onDone }: { listings: ListingHeader[]; onDone: () => void }) {
  const choices = listings.filter(listing => listing.listingId);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<"price" | "availability">("price");
  const [price, setPrice] = useState("");
  const [availability, setAvailability] = useState<AvailabilityDraft>({ kind: "in-stock", shipsOn: "", days: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  if (!choices.length) return null;
  async function apply() {
    const ids = selected.filter(id => choices.some(listing => listing.listingId === id));
    if (!ids.length) return;
    let change: Parameters<typeof bulkEditListings>[1];
    if (bulk === "price") {
      if (!/^\d+$/.test(price.trim()) || Number(price) === 0) {
        setError(price.trim() === "0" ? t("native.store.priceAboveZero") : t("native.store.priceWhole"));
        return;
      }
      change = { price: Number(price) };
    } else {
      const terms = purchaseTerms("1", availability);
      if (typeof terms === "string") {
        setError(terms);
        return;
      }
      change = { availability: terms.availability };
    }
    setBusy(true);
    setError(null);
    try {
      if (needsUnlock) {
        await unlockWallet(passphrase);
        setPassphrase("");
        setNeedsUnlock(false);
      }
      await bulkEditListings(ids, change);
      setSelected([]);
      onDone();
    } catch (err) {
      if (isLocked(err)) {
        setNeedsUnlock(true);
        setError(t("native.store.unlockListings"));
      } else setError(passphraseError(err, t("native.store.listingsNotChanged")));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={t("native.store.editSelected")}>
      <Text style={ui.muted}>{t("native.store.bulkNote")}</Text>
      <View style={styles.choices}>
        <Pressable accessibilityRole="button" onPress={() => setBulk("price")} style={[styles.choice, bulk === "price" && styles.choiceOn]}>
          <Text style={[styles.choiceText, bulk === "price" && styles.choiceTextOn]}>{t("native.store.price")}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => setBulk("availability")} style={[styles.choice, bulk === "availability" && styles.choiceOn]}>
          <Text style={[styles.choiceText, bulk === "availability" && styles.choiceTextOn]}>{t("listingEditor.availability")}</Text>
        </Pressable>
      </View>
      {bulk === "price" ? (
        <TextInput accessibilityLabel={t("variant.regularPrice")} value={price} onChangeText={setPrice} keyboardType="number-pad" placeholder="1800" style={ui.input} />
      ) : (
        <View style={styles.choices}>
          {(["in-stock", "pre-order", "made-to-order", "away"] as const).map(kind => (
            <Pressable key={kind} accessibilityRole="button" onPress={() => setAvailability({ ...availability, kind })} style={[styles.choice, availability.kind === kind && styles.choiceOn]}>
              <Text style={[styles.choiceText, availability.kind === kind && styles.choiceTextOn]}>{t(kind === "in-stock" ? "listingEditor.avail.inStock" : kind === "pre-order" ? "listingEditor.avail.preOrder" : kind === "made-to-order" ? "listingEditor.avail.madeToOrder" : "listingEditor.avail.away")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {availability.kind === "pre-order" && bulk === "availability" ? <TextInput accessibilityLabel={t("listingEditor.shipsOn")} value={availability.shipsOn} onChangeText={shipsOn => setAvailability({ ...availability, shipsOn })} placeholder="YYYY-MM-DD" style={ui.input} /> : null}
      {availability.kind === "made-to-order" && bulk === "availability" ? <TextInput accessibilityLabel={t("native.store.readyInDays")} value={availability.days} onChangeText={days => setAvailability({ ...availability, days })} keyboardType="number-pad" placeholder="14" style={ui.input} /> : null}
      {choices.map(listing => (
        <Pressable key={listing.listingId} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(listing.listingId!) }} onPress={() => setSelected(current => current.includes(listing.listingId!) ? current.filter(id => id !== listing.listingId) : [...current, listing.listingId!])}>
          <Text style={ui.muted}>{t(selected.includes(listing.listingId!) ? "native.store.selectedItem" : "native.store.selectItem", { title: listing.title })}</Text>
        </Pressable>
      ))}
      {needsUnlock ? <TextInput accessibilityLabel={t("walletLock.passphraseLabel")} value={passphrase} onChangeText={setPassphrase} secureTextEntry autoCapitalize="none" style={ui.input} /> : null}
      {error ? <Notice tone="error" text={error} /> : null}
      <Button label={busy ? t("storeSetup.signing") : t("native.store.applySelected")} busy={busy} disabled={!selected.length} onPress={() => void apply()} />
    </Card>
  );
}

function DisplayName({ saved }: { saved: string }) {
  const [name, setName] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const refused = displayNameError(name);
  async function save() {
    if (refused) {
      setError(refused);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (needsUnlock) {
        await unlockWallet(passphrase);
        setPassphrase("");
        setNeedsUnlock(false);
      }
      const next = await updateProfile({ name: name.trim() });
      setName(next.name);
      await sync();
    } catch (err) {
      if (isLocked(err)) {
        setNeedsUnlock(true);
        setError(t("native.store.unlockName"));
      } else setError(passphraseError(err, t("native.store.nameNotSaved")));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={t("storeSetup.displayName")}>
      <Text style={ui.muted}>{t("native.store.displayNameHint", { name: saved })}</Text>
      <TextInput accessibilityLabel={t("storeSetup.displayName")} value={name} onChangeText={setName} maxLength={64} autoCapitalize="words" style={ui.input} />
      {refused ? <Notice tone="error" text={refused} /> : null}
      {needsUnlock ? <TextInput accessibilityLabel={t("walletLock.passphraseLabel")} value={passphrase} onChangeText={setPassphrase} secureTextEntry autoCapitalize="none" style={ui.input} /> : null}
      {error && error !== refused ? <Notice tone="error" text={error} /> : null}
      <Button label={busy ? t("storeSetup.signing") : t("native.store.saveName")} busy={busy} disabled={refused !== null} onPress={() => void save()} />
    </Card>
  );
}

export function StoreScreen({ onRefresh }: { onRefresh: () => void }) {
  const session = useSession();
  const { catalog, error } = useCatalog();
  const [editing, setEditing] = useState<ListingHeader | SavedDraft | null | "new">(null);
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const queuedTargets = new Set([...session.queue.pending, ...(session.queue.inFlight?.requests ?? [])].map(m => (m.body as { target?: string } | undefined)?.target));
  const collection = session.replica.collections.catalog;
  const own = catalog?.stores.find((store) => store.own);
  useEffect(() => {
    if (!own || editing !== null) return;
    void fetchDrafts().then(setDrafts).catch(() => setDrafts([]));
  }, [own, editing]);
  if (editing !== null) {
    const unpublished = editing !== "new" && "draftId" in editing ? editing : null;
    const published = editing !== "new" && !("draftId" in editing) ? editing : null;
    return <ListingEdit listing={published} unpublished={unpublished} onClose={() => setEditing(null)} />;
  }
  return (
    <ScrollView contentContainerStyle={ui.screen}>
      <Text style={ui.title}>{own?.name || catalog?.store.name || t("nav.yourStore")}</Text>
      {session.lastError ? <Notice tone="error" text={session.lastError} /> : null}
      {error ? <Notice tone="error" text={error} /> : null}
      {session.refused.length ? (
        <Card title={t("native.store.refusedChanges")}>
          {session.refused.map((outcome, i) => (
            <Text key={i} style={ui.muted}>
              {outcome.mutation.label}: {String((outcome.result.body as { error?: string } | null)?.error ?? outcome.result.status)}
            </Text>
          ))}
          <Button label={t("update.dismiss")} kind="plain" onPress={dismissRefused} />
        </Card>
      ) : null}
      {!catalog && !error ? <Notice text={session.syncing ? t("native.store.loadingStore") : t("native.store.notSynced")} /> : null}
      {catalog ? (
        <>
          {own ? <DisplayName key={own.key} saved={own.name} /> : null}
          <Card title={t("native.store.overview")}>
            <Row label={t("nav.stores")} value={String(catalog.stores.length)} />
            <Row label={t("nav.listings")} value={String(catalog.listings.length)} />
            <Row label={t("listingEditor.rating")} value={t(`listingEditor.rating.${catalog.store.contentRating}`)} />
            {catalog.rejected ? <Row label={t("native.store.failedSignature")} value={String(catalog.rejected)} /> : null}
            {collection?.error ? <Row label={t("native.node.lastSync")} value={t("native.store.lastSyncFailed", { code: collection.error.code })} /> : null}
          </Card>
          {drafts.length ? (
            <Card title={t("native.store.drafts")}>
              <Text style={ui.muted}>{t("native.store.draftsNote")}</Text>
              {drafts.map((draft) => (
                <Button key={draft.draftId} label={draft.listing.title || t("listings.untitledDraft")} kind="plain" onPress={() => setEditing(draft)} />
              ))}
            </Card>
          ) : null}
          {own ? <CouponEditor onDone={onRefresh} /> : null}
          <BulkEdit listings={catalog.listings.filter(listing => own && listing.storeId === own.key)} onDone={onRefresh} />
          <Card title={t("nav.listings")}>
            {own ? <Button label={t("listingEditor.newListing")} onPress={() => setEditing("new")} /> : <Text style={ui.muted}>{t("native.store.noStorefront")}</Text>}
            {catalog.listings.length === 0 ? <Text style={ui.muted}>{t("native.store.noListings")}</Text> : null}
            {catalog.listings.map(listing => (
              <Listing
                key={listing.hash}
                listing={listing}
                queued={queuedTargets.has(listing.hash)}
                canEdit={!!own && listing.storeId === own.key && !!listing.listingId}
                ownWithoutId={!!own && listing.storeId === own.key && !listing.listingId}
                onEdit={() => setEditing(listing)}
                onRate={rating =>
                  void queueEdit({
                    method: "POST",
                    path: "/content-labels",
                    body: { target: listing.hash, rating, tags: listing.contentTags },
                    label: t("native.store.rateLabel", { title: listing.title, rating: t(`listingEditor.rating.${rating}`) }),
                  })
                }
              />
            ))}
          </Card>
        </>
      ) : null}
      <Button label={session.syncing ? t("native.orders.syncing") : t("native.orders.syncNow")} kind="plain" busy={session.syncing} onPress={onRefresh} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  listing: { borderTopWidth: 1, borderTopColor: LINE, paddingTop: 16 },
  listingHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: SOFT },
  listingText: { flex: 1, gap: 6 },
  listingTitle: { fontSize: 16, fontWeight: "600", color: NAVY },
  chevron: { fontSize: 22, color: MUTED, width: 22, textAlign: "center" },
  rating: { gap: 8, paddingTop: 10 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  choice: { backgroundColor: SOFT, borderRadius: 999, minHeight: 44, justifyContent: "center", paddingVertical: 10, paddingHorizontal: 14 },
  choiceOn: { backgroundColor: NAVY },
  choiceText: { color: NAVY, fontWeight: "600" },
  choiceTextOn: { color: "#fff" },
});
