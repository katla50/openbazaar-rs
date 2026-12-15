# NB-START.md — hvor neste økt fortsetter

Kort startkart. De absolutte reglene står i `AGENT.md`; denne filen sier
bare hvor arbeidet står og hva som er neste steg.

## Status

- Gren: `nb-i18n-infra`, base `0c978de` (i `NB-BASE.txt`), 36 commits over `main`.
- PR-serie-grener, alle pushet til `origin` og verifisert hver for seg:
  `pr/1-i18n-layer`, `pr/2-nok-rate-table`, `pr/3-extract-strings`,
  `pr/4-nok-display`, `pr/5-shipping-terms` — se `NB-PR.md`.
  Synklogg: `NB-SYNC.md`.
- `origin` = https://github.com/katla50/openbazaar-rs (forken). `upstream` =
  OpenBazaar/openbazaar-rs med `DISABLED-no-push` som push-URL.
  **Ingen PR er åpnet, og ingenting er pushet til upstream.**
- `npm run typecheck` + `npm test` er grønne: 457 tester (inkl. `format.test.ts` og `countries.test.ts`).
- `npx expo export --platform web` er grønn og `apps/mobile/dist` er bygget.
- **Fase 2 er ferdig for UI og e2e:** alle synlige strenger i TSX/native/logikk
  går gjennom `t()`, og e2e-forventningene er oppdatert til bokmål.
- **Fase 4 (frakt og land) er implementert:**
  - `src/countries.ts` holder ISO-kodene og lagrede engelske navn urørt; visning
    går gjennom `countryName()`, `placeDisplayName()`, `countryListName()` og
    `countriesByDisplayName()` (Intl.DisplayNames, norsk rekkefølge i velgere).
    `src/countries.test.ts` dekker bokmål/engelsk, koder vs. lagrede navn og
    rekkefølge.
  - Faste frakttjenestenavn (`Standard`, `Economy`, `Expedited`, …) vises via
    `choiceDisplayName()` i butikk, kasse og redigering; lagrede verdier blir
    engelske. Frie tjenester (f.eks. Posten/Bring/Helthjem) er fortsatt
    selgerinnhold, ikke hardkodet.
  - Land vises lokalisert i produktkort/-detalj, filtre, handlekurv, kasse,
    adressekort, butikkfront, butikkatalog, frakttjenesters destinasjoner
    (`USA, Norge`) og sporing; App.tsx-native adresse- og fraktflater bruker
    eksisterende `address.*`/`checkout.*`-nøkler og nye `native.shop.*`-nøkler.
  - Henting/lokal pickup vises fortsatt via `listing.pickupNote`,
    `product.pickupAvailable` og `address.note`; ingen logikk endret.
- **Fase 3 (NOK og valuta) er implementert:**
  - Node `/rates` tar nå NOK fra Coinbase-kilden og `/rates`-svaret; XMR/ZEC
    fiat skaleres fra samme BTC-kart. `fiat::CURRENCIES` og eier-listinger
    godtar NOK. Ingen betalings-/escrow-/protokollkode er berørt.
  - `src/format.ts` samler norsk tallformattering (mellomrom, komma),
    `kr 1 234,50`, breddegradsparsing (både «12,50» og «12.50»), og
    `money.approx` («Ca» / «≈»).
  - NOK er forvalgt visningsvaluta (lagret valg respekteres fortsatt), og
    `PRICE_CURRENCIES`/coupons tilbyr NOK for selgere. Feltet `currency` kan
    lagre «NOK» uten at betalingsflyten endres (alt gjøres opp i sats).
  - Alle numeriske `toLocaleString`-kall i UI er byttet til `formatNumber`
    (prisperker, frakt, fiatestimat, ordresummer, balanser, lister).
  - Mocked e2e (`npx playwright test`): 116 passed, 1 skipped
    (`sales-preview` krever `OB_SALES_PREVIEW_COUNT`). Ny `e2e/currency.spec.ts`
    dekker NOK som standard, kr-estimat og lagring av valgt visningsvaluta.
  - Real-node e2e (`--project=real`): 21 passed, 3 skipped (krever
    `bitcoind`/`monerod`). Kjør `npm run test:ui` for full bygging + kjøring.
  - Crawl-selftest (`--project=crawl e2e/crawl/selftest.spec.ts`): 3 passed.
    Full crawl (`npm run test:crawl`) er ikke kjørt etter norske strenger;
    `e2e/crawl/known.ts` er oppdatert til norske kontrollnavn.
  - Node-tester kjørt målrettet: `cargo test -p ob-node --lib rates`, `fiat`,
    `seller_store`, `fiat_price_is_signed`, `cargo build -p ob-node --locked`.
- Merk: `--fixed-rates` er fortsatt USD-basert for deterministiske tester;
  NOK-kursen kommer fra Coinbase i vanlig drift (og dekkes av parse-/format-/
  listingtester). Vurder `BTCNOK` i `--fixed-rates` bare hvis real-node e2e
  skal vise NOK-estimater.
- Norske visningshjelpere: `orderStatusText()`, `returnStateLabel()`,
  `categoryDisplayName()`, `choiceDisplayName()`, `countryName()`,
  `placeDisplayName()`, `countryListName()`, `formatNumber()`,
  `formatCurrency()`, lokaliserte sikkerhetsetiketter i filterårsaker.
  Lagrede/protokollverdier er fortsatt engelske.

## Neste steg (i rekkefølge)

1. **Kjør full crawl:** `npm run test:crawl` mot bygget node/eksport og se om
   norske navn avdekker nye kjente funn i `e2e/crawl/known.ts`.
2. **Valgfri fase 2-opprydding:** App.tsx-native har fortsatt eldre engelske
   strenger utenfor adresse/frakt/valuta (f.eks. sikkerhetsfiltre, ordrelister
   og noen knapper), og interne parserfeilmeldinger i `src/commerce.ts` bør
   kartlegges og ev. gjennom `t()`.
3. **Fase 5 — PR-serien er klar og pushet til forkens `origin`**
   (ingen PR åpnet, ingenting til upstream). Se `NB-PR.md`:
   `pr/1-i18n-layer` (mot `main`), `pr/2-nok-rate-table` (mot `main`),
   `pr/3-extract-strings` (mot 1), `pr/4-nok-display` (mot 3),
   `pr/5-shipping-terms` (mot 4). Alle er verifisert på nytt i denne serien:
   typecheck + tester grønne (440/447/453/457), `npm run build` grønn, og
   `cargo test -p ob-node --lib` grønn for `fiat::`/`rates::`/
   `seller_store_tests::` på PR 2. `NB-SYNC.md` har synkloggen.
   Gjenstår: Kjetil åpner PR-ene i forkens navnerom, og å bestemme når
   `nb.json` (norsk) er kvalitetssikret nok til å tilbys oppstrøm.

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
  (Bitcoin/Lightning/Monero/Zcash), `CONDITION_LABELS` (getters, ikke frosne),
  taksonominavn (`categoryDisplayName()`), faste forslagsvalg
  (`choiceDisplayName()`) og lagrede land (`countryName()`).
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
Onboarding: lommebokpassfrase → 12 ord → «Handle». `--vault file` og
`--no-introductions` er kun for test (ingen Tor, ingen katalogtjeneste).

## Playwright-lokale særkrav

Browser-cachen mangler `chrome-headless-shell` og `ffmpeg` for den
Playwright-versjonen som er installert. Lokalt er disse symlinket:

```bash
ln -sf /usr/bin/chromium \
  ~/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell
mkdir -p ~/.cache/ms-playwright/ffmpeg-1013
ln -sf /usr/bin/ffmpeg ~/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux
```
