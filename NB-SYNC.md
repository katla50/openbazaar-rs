# NB-SYNC.md — synk med oppstrøm

Én linje per synk. Regelen fra `AGENT.md`: `git log main ^upstream/main --oneline`
skal forbli kort, og hver fil som krevde manuell løsning skal stå her.

## Format

```
### <dato> — <upstream-SHA kort>
- upstream/main: <sha> (<emne>)
- NB-BASE.txt oppdatert: <gammel> -> <ny>
- manuell konfliktløsning: <fil> (<hvorfor>)
- tester: npm run typecheck / npm test / cargo test
- bemerkning: <hva diff-flaten sier om vedlikeholdsbyrden>
```

## Logg

### 2026-12-14 — grunnoppsett
- upstream/main: `0c978de` (feat(ui): demo store badges, live-first sorting,
  live-sellers filter, and listing-lock e2e fix (#285))
- NB-BASE.txt oppdatert: ingen (dette er basen, `0c978de`)
- manuell konfliktløsning: ingen (første oppsett)
- tester: `npm run typecheck` + `npm test` 440/440 grønne, `cargo test` grønt
  før noen endring
- bemerkning: forkens `main` = upstream `main`. `origin` peker på forkens
  GitHub-konto, `upstream` på OpenBazaar/openbazaar-rs med `DISABLED-no-push`
  som push-URL. Alt arbeid ligger på `nb-i18n-infra` (nå 36 commits), pluss
  PR-serie-grenene `pr/1-i18n-layer` … `pr/5-shipping-terms`.

### Synk 1 — ikke kjørt ennå
- upstream/main har stått på `0c978de` siden oppsettet (sjekket 2026-12-15).
  Ingen synk trengs; `git log main ^upstream/main --oneline` er tom.
- Ved neste synk: `git fetch upstream`, `git checkout main && git merge
  upstream/main`, `git push origin main`, og deretter rebase `nb-i18n-infra`
  og hver av de oppdelte grenene mot ny `main`. Konfliktflaten å se etter:
  `src/i18n/en.json` og `nb.json` vokser med hver streng som trekkes ut, så en
  upstream-endring i en TSX-fil kolliderer bare i den filen — ikke i
  katalogene. Er diff-flaten blitt for stor, er det fase 1 som har feilet og
  som må strammes.
