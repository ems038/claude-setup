# Profil: power — Obsidian-for-Claude architektura

Nadmnožina `standard.md`. Přidává: persistentní paměť (vaulty + indexy),
graphify, caveman režim, review pipeline, pravidla pro agenty.
Tyto sekce se (upravené o odpovědi uživatele) generují do `~/.claude/CLAUDE.md`.

## Memory — architektura vaultů

Dvě vrstvy paměti, obě povinné udržovat:

1. **Globální vault `~/vault`** (plugin claude-obsidian) — průřezové znalosti
   napříč projekty. Struktura: `wiki/hot.md` (čti PRVNÍ, ~500 slov),
   `wiki/index.md` (katalog), `wiki/log.md` (append-only, nové nahoru).
2. **Repo vault `<repo>/vault/`** — projektová paměť (architecture, decisions,
   gaps), verzovaná s repem. Každý projekt, na kterém se pracuje opakovaně,
   ho má mít.

### Pravidla aktualizace memory

- Nový poznatek s přesahem přes projekty → globální vault (`/save`).
- Projektové rozhodnutí/architektura → repo vault, commitovat s kódem.
- **Indexy jsou povinné:** po každém zápisu aktualizuj `wiki/index.md`
  (globální) resp. index repo vaultu; CLAUDE.md projektu má obsahovat
  navigační index do repo vaultu (kde co hledat).
- Nikdy nespoléhej na paměť konverzace — ověřuj proti vaultu a primárním
  zdrojům (source-of-truth hierarchie: vault → primární dokumenty → docs).
- Zastaralé záznamy opravuj/maž při nálezu, ne „někdy potom".

## Graphify

- `/graphify <cesta>` → knowledge graph do `graphify-out/` (HTML + JSON +
  Obsidian notes). Hook přestavuje AST vrstvu při commitu automaticky;
  sémantickou vrstvu obnovuj `/graphify . --update` po větších změnách docs.
- `graphify-out/notes/` lze ingestovat do vaultu.

## Komunikace — caveman

Plugin caveman: úsporný režim odpovědí (~75 % méně tokenů, plná technická
přesnost). Vypnutí: „stop caveman". Kód, commity a bezpečnostní varování
vždy normálně.

## Review pipeline (před merge/dokončením)

1. `/code-review` na diff (bugy, korektnost) — u větších celků „superreview":
   vyšší effort level, případně `ultra` (cloud multi-agent).
2. **code-simplifier** agent na zjednodušení při zachování funkce.
3. `/security-review` u změn dotýkajících se vstupů, auth, dat.
4. Verifikace před tvrzením „hotovo": spustit testy/build, ukázat výstup
   (superpowers: verification-before-completion).

## Plánování

- Netriviální práce: nejdřív plán (superpowers: brainstorming → writing-plans),
  až pak kód. Plán = kroky, dotčené soubory, rizika.
- Plány s checkpointy; průběžně odškrtávat, ne převyprávět na konci.

## Agenti a zdroje stroje

- **Agent spawning nesmí zahltit paměť stroje:** neparalelizuj těžké procesy
  (uploady GB souborů, buildy, indexace) — sekvenčně, s limity.
- Dlouhé/těžké úlohy: `systemd-run --user -p MemoryMax=…` nebo aspoň
  `nohup` + omezený počet workerů; proces musí přežít pád session a nesmět
  session zabít (OOM killer zabíjí celý cgroup terminálu).
- Subagenty používej pro čtení/výzkum (levné), ne hromadně pro těžké exekuce.
- Před spuštěním více agentů: odhadni RAM/kontext dopad; při pochybách jeden.

## Data

- Velká data (datasety, checkpointy, modely) → HuggingFace dataset
  (private), git jen kód + malé artefakty; do README datasetu restore návod.
- `.gitignore` před prvním commitem: venv, cache, buildy, data, `.env`.
