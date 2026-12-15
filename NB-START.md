# NB-START.md — hvor neste økt fortsetter

Kort startkart. De absolutte reglene står i `AGENT.md`; denne filen sier
bare hvor arbeidet står og hva som er neste steg.

## Status

- Gren: `nb-i18n-infra`, base `0c978de` (i `NB-BASE.txt`), 29 commits over `main`.
- `origin` = https://github.com/katla50/openbazaar-rs (forken). `upstream` =
  OpenBazaar/openbazaar-rs med `DISABLED-no-push` som push-URL.
  **Ingen PR er åpnet, og ingenting er pushet til upstream.**
- `npm run typecheck` + `npm test` er grønne: 447 tester.
- `npx expo export --platform web` er grønn og `apps/mobile/dist` er bygget.
- **Fase 2 er ferdig for UI og e2e:** alle synlige strenger i TSX/native/logikk
  går gjennom `t()`, og e2e-forventningene er oppdatert til bokmål.
  - Mocked e2e (`npx playwright test`): 115 passed, 1 skipped
    (`sales-preview` krever `OB_SALES_PREVIEW_COUNT`).
  - Real-node e2e (`--project=real`): 21 passed, 3 skipped (krever
    `bitcoind`/`monerod`). Kjør `npm run test:ui` for full bygging + kjøring.
  - Crawl-selftest (`--project=crawl e2e/crawl/selftest.spec.ts`): 3 passed.
    Full crawl (`npm run test:crawl`) er ikke kjørt etter norske strenger;
    `e2e/crawl/known.ts` er oppdatert til norske kontrollnavn.
- Norske visningshjelpere: `orderStatusText()`, `returnStateLabel()`,
  `categoryDisplayName()`, `choiceDisplayName()`, `countryName()`
  (`Intl.DisplayNames`), lokaliserte sikkerhetsetiketter i filterårsaker.
  Lagrede/protokollverdier er fortsatt engelske.

## Neste steg (i rekkefølge)

1. **Valgfri fase 2-opprydding:** interne parserfeilmeldinger i
   `src/commerce.ts` (og ev. `throw new Error` som ikke når UI) er ikke
   kartlagt; sjekk om noen kan vises og trekk dem gjennom `t()`.
2. **Kjør full crawl:** `npm run test:crawl` mot bygget node/eksport og se om
   norske navn avdekker nye kjente funn i `e2e/crawl/known.ts`.
3. **Fase 3 (NOK)** er ikke startet: BTCNOK/NOK i kurstabell og valgliste,
   NOK som forvalgt visning, norsk tallformatering/kr-notasjon.
4. **Fase 4 (frakt/land)** gjenstår å kvalitetssikre: land vises nå lokalisert
   via `Intl.DisplayNames`, men frakt-terminologi/placement og ev. Posten/Bring-
   hints må gjennomgås mot `AGENT.md` og `i18n/TERMS.md`.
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
