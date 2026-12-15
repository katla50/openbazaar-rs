# NB-PR.md — PR-serien til oppstrøm

Alt her ligger på **forken** (`origin` = https://github.com/katla50/openbazaar-rs).
Ingenting er pushet til https://github.com/OpenBazaar/openbazaar-rs, og ingen
PR er åpnet. `upstream` har `DISABLED-no-push` som push-URL, så et uhell kan
ikke skje.

## Rekkefølgen (hver PR bygger på den forrige)

| # | Gren | Mot | Innhold | Diff |
|---|---|---|---|---|
| 1 | `pr/1-i18n-layer` | `main` | i18n-laget: `src/i18n/{index.ts,en.json,nb.json,TERMS.md}`, `catalogs.test.ts`, og `ListingBuy.tsx` som mønsterfil | 6 filer, +142/−10 |
| 2 | `pr/2-nok-rate-table` | `main` | NOK i nodens kurstabell og i fiat-prisvalidering (`crates/node`: `rates.rs`, `fiat.rs`, `own_listings.rs` + tester) | 5 filer, +20/−8 |
| 3 | `pr/3-extract-strings` | `pr/1-i18n-layer` | hele UI-et og logikkmodulene gjennom `t()`, og e2e-forventningene oppdatert | 246 filer, +10336/−3015 |
| 4 | `pr/4-nok-display` | `pr/3-extract-strings` | NOK som visningsvaluta + `src/format.ts` (norsk tallformattering, `kr 1 234,50`) | 65 filer, +881/−616 |
| 5 | `pr/5-shipping-terms` | `pr/4-nok-display` | norsk land- og frakttjenesteterminologi (`countryName()`, `choiceDisplayName()`) | 23 filer, +400/−224 |

Alle fem er pushet til forkens `origin`. PR-ene åpnes mot
`katla50/openbazaar-rs:main` — altså i forkens eget navnerom — ikke mot
OpenBazaar/openbazaar-rs.

## Verifisert på hver gren

- `npm run typecheck` og `npm test` i `apps/mobile`: 440 / 440 (PR 1),
  447 / 447 (PR 3), 453 / 453 (PR 4), 457 / 457 (PR 5).
- `npm run build` (expo web-eksport) på PR 3, 4 og 5.
- `cargo test -p ob-node --locked --lib` for `fiat::`, `rates::` og
  `seller_store_tests::` på PR 2: 38 tester, alle grønne.
- PR 2 er den eneste Rust-endringen i hele arbeidet. Ingen
  betalings-, escrow-, Lightning- eller protokollkode er berørt.

## Hvordan PR 2 ble skilt ut

NOK-tillegget lå først midt i en 246-filers commit. Det er plukket ut med
`git cherry-pick f506bf4` til en egen gren, slik at Rust-endringen kan
vurderes og slås inn for seg. PR 3–5 er plukket ut på samme måte, med
`nb-i18n-infra`-versjonen av katalogene ved konflikt (katalogene vokser
gjennom hele serien, så hver mellomliggende commit får dem i den formen
den commiten trengte).

## Pitch til oppstrøm (når Kjetil sier ja)

Kort, ydmyk, teknisk:

> Dette legger et tynt oversettelseslag i `apps/mobile/src/i18n` (ingen nye
> avhengigheter, ingen byggesteg: `t()` og to flate JSON-kataloger med
> engelsk som fallback). Engelsk er urørt og er fortsatt kilden; `en.json`
> har nøyaktig samme tekst som i dag. Alt som er data — ordrestatuser,
> returstatusser, rail-navn, lagrede landenavn, taksonominavn — er fortsatt
> engelsk i protokollen og mappes bare til visningstekst. `catalogs.test.ts`
> holder de to katalogene i synk. Delene kan tas hver for seg: laget alene
> (PR 1), eller strengtrekkingen (PR 3).

Norsk `nb.json` bør først leveres når den er kvalitetssikret; prosjektet har
hatt en flerspråklig brukerbase tidligere.
