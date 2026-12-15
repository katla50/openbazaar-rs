# NB-BRANCHES.md — grenene i fork-en

Alle grener ligger på **forken** (`origin` = https://github.com/katla50/openbazaar-rs).
Dette prosjektet leverer ikke bidrag til upstream: ingenting er pushet til
https://github.com/OpenBazaar/openbazaar-rs, og ingen PR skal åpnes der.
`upstream` har `DISABLED-no-push` som push-URL, så et uhell kan ikke skje.
Upstream brukes bare som kilde å synkronisere fra (se `NB-SYNC.md`).

## Arbeidsgrenen

`nb-i18n-infra` — hele arbeidet, 37 commits over `main` (base `0c978de`,
i `NB-BASE.txt`). Det er denne grenen som er den norske versjonen; den er
pushet til `origin/nb-i18n-infra`.

## Oppdelte grener (samme innhold, mindre biter)

Laget for oversikt og for lett rebase ved synk. De er **stablet**: hver
bygger på den forrige, og de er ikke ment som PR-er til noen.

| # | Gren | Mot | Innhold | Diff |
|---|---|---|---|---|
| 1 | `pr/1-i18n-layer` | `main` | i18n-laget: `src/i18n/{index.ts,en.json,nb.json,TERMS.md}`, `catalogs.test.ts`, og `ListingBuy.tsx` som mønsterfil | 6 filer, +142/−10 |
| 2 | `pr/2-nok-rate-table` | `main` | NOK i nodens kurstabell og i fiat-prisvalidering (`crates/node`: `rates.rs`, `fiat.rs`, `own_listings.rs` + tester) | 5 filer, +20/−8 |
| 3 | `pr/3-extract-strings` | `pr/1-i18n-layer` | hele UI-et og logikkmodulene gjennom `t()`, og e2e-forventningene oppdatert | 246 filer, +10336/−3015 |
| 4 | `pr/4-nok-display` | `pr/3-extract-strings` | NOK som visningsvaluta + `src/format.ts` (norsk tallformattering, `kr 1 234,50`) | 65 filer, +881/−616 |
| 5 | `pr/5-shipping-terms` | `pr/4-nok-display` | norsk land- og frakttjenesteterminologi (`countryName()`, `choiceDisplayName()`) | 23 filer, +400/−224 |

Navnene har `pr/`-prefiks fra da serien ble tenkt som PR-er; de er bare
grenenavn nå. Innholdet i 1+3+4+5 tilsvarer `nb-i18n-infra` (minus
NB-dokumentene), og 2 er den eneste Rust-endringen i hele arbeidet.

## Verifisert på hver gren

- `npm run typecheck` og `npm test` i `apps/mobile`: 440/440 (1), 447/447 (3),
  453/453 (4), 457/457 (5).
- `npm run build` (expo web-eksport) på 3, 4 og 5.
- `cargo test -p ob-node --locked --lib` for `fiat::`, `rates::` og
  `seller_store_tests::` på 2: 38 tester, alle grønne. Ingen betalings-,
  escrow-, Lightning- eller protokollkode er berørt.

## Hvordan grenene ble skilt ut

NOK-tillegget lå først midt i en 246-filers commit og er plukket ut med
`git cherry-pick` til en egen gren, slik at Rust-endringen kan vurderes for
seg. 3–5 er plukket ut på samme måte, med `nb-i18n-infra`-versjonen av
katalogene ved konflikt (katalogene vokser gjennom hele serien, så hver
mellomliggende commit får dem i den formen den commiten trengte).
