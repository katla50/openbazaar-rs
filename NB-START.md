# NB-START.md — hvor neste økt fortsetter

Kort startkart. De absolutte reglene står i `AGENT.md`; denne filen sier
bare hvor arbeidet står og hva som er neste steg.

## Status

- Gren: `nb-i18n-infra`, base `0c978de` (i `NB-BASE.txt`), 15 commits over `main`.
- `origin` = https://github.com/katla50/openbazaar-rs (forken). `upstream` =
  OpenBazaar/openbazaar-rs med `DISABLED-no-push` som push-URL.
  **Ingen PR er åpnet, og ingenting er pushet til upstream.**
- Sist grønne: `npm run typecheck` + `npm test` (447 tester) og
  `npx expo export --platform web`.
- Sist verifisert ende-til-ende lokalt: noden under «Kjøre lokalt» serverte
  web-eksporten, og navigasjon, Butikker, Handlekurv, Ordrer og Lommebok
  rendret på bokmål uten sidefeil.

## Neste steg (i rekkefølge)

1. **Fase 2, strengtrekking videre.** Igjen i `apps/mobile/src/marketplace/`
   (antall engelske JSX-strenger per fil, høyest først):
   `Classifieds.tsx` 29, `Safety.tsx` 27, `ModeratorDesk.tsx` 24,
   `Coupons.tsx` 19, `LightningSettings.tsx` 17, `WalletLock.tsx` 13,
   `ModeratorProfile.tsx` 13, `HomeDevicesCard.tsx` 12, `Reviews.tsx` 10,
   `ZcashSettings.tsx` 10, `TorStatus.tsx` 9, `MoneroSettings.tsx` 9,
   `Labelers.tsx` 9, `StoreSetup.tsx` 8, `HomeConnectCard.tsx` 8,
   `TorOrders.tsx` 7, `TorOrderDetail.tsx` 8, `OwnStore.tsx` 6,
   `OfferInbox.tsx` 6, `DisputeShipment.tsx` 6, `CaseRefunds.tsx` 6.
   Utenom `marketplace/`: `App.tsx`, og feilmeldinger i `src/catalog.ts`,
   `src/seller.ts`, `src/storeDirectory.ts`, `src/directStore.ts`.
2. **Kategorinavn** (`CATEGORY_NAMES`/`TAXONOMY` i `src/commerceDraft.ts` og
   `src/listingFields.ts`) — egen pass, fordi navnene også er faste
   identifikatorer i taksonomien. Ikke rør uten å skille visningsnavn fra id.
3. **E2E-forventninger** i `apps/mobile/e2e/` (34 spek-filer) matcher engelsk
   tekst og feiler nå på de konverterte skjermene. Oppdater dem til norske
   strenger. `npm run test:ui` bygger ob-node + web-eksporten selv.
4. **Fase 3 (NOK)** og **fase 4 (frakt/land)** er ikke startet.
5. **Fase 5**: PR-serie til upstream (infrastruktur først), og `NB-SYNC.md`.

## Mønsteret som er brukt (følg det)

- Nye nøkler i `src/i18n/en.json` + `nb.json`, sortert, i grupper per skjerm
  (`bag.*`, `checkout.*`, `orders.*`, `wallet.*`, …). `src/i18n/catalogs.test.ts`
  krever samme nøkler og samme `{{navn}}` i begge filer.
- Plural: `.one` / `.other`, valgt av `count`-parameteren i `t()`.
- Komponenter: `import { t } from "../i18n"` og `t("key")` i JSX.
- Rene logikkmoduler: `import { t } from "./i18n/index.ts"` (eksplisitt `.ts`,
  ellers feiler node-testkjøreren på mappe-import).
- `PageHeading` oversetter `title`/`description` selv, så kallere sender nøkler.
- `Field`/`ChoiceOrOther`/`CountryPicker` i `EditorFields.tsx` tar nøkler.
- Ordrestatuser er **data**: sammenlign alltid mot den lagrede verdien
  (`"Awaiting payment"`, `"Paid"`, …), og vis gjennom `orderStatusText()` i
  `src/orderStatus.ts`. Aldri oversett verdien selv.
- Samme regel for `RETURN_STATES` (`returnStateLabel()`), rail-navn
  (Bitcoin/Lightning/Monero/Zcash) og `CONDITION_LABELS` (getters, ikke frosne).
- Nye engelske strenger i en logikkmodul som testes: sett `setLocale("en")` i
  testen (eller `beforeEach`), siden appen starter på `nb`.

## Kjøre lokalt for en test

```bash
cd apps/mobile && npx expo export --platform web     # hvis dist er utdatert
cd ../.. && ./target/debug/ob-node serve 48187 --network testnet4 \
  --data-dir /tmp/ob-lumo-test --vault file --no-introductions \
  --fixed-rates BTCUSD=100000,ZECUSD=100,XMRUSD=300 --local-shop apps/mobile/dist
```

Åpne så http://127.0.0.1:48187/ i en nettleser. Noden serverer web-eksporten
på localhost og parer seg selv (localhost-cookie), så ingen paret kode trengs;
JSON-rutene (`/version`, `/catalog`) svarer 403 uten `X-Ob-Pair`-tokenet.
Onboarding: lommebokpassfrase → 12 ord → «Shop». `--vault file` og
`--no-introductions` er kun for test (ingen Tor, ingen katalogtjeneste).
