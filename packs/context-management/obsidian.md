# Obsidian vault — struktura a konvence

Globální vault (`~/vault`) spravovaný pluginem **claude-obsidian**.

## Struktura

```
~/vault/
├── CLAUDE.md          # instrukce pro Claude: mode, VAULT_PATH, konvence
├── wiki/              # LLM-kurátorovaná vrstva
│   ├── hot.md         # ~500-slovní cache poslední práce — čte se PRVNÍ
│   ├── index.md       # master katalog všech stránek
│   ├── log.md         # append-only historie (nejnovější nahoře)
│   ├── overview.md
│   ├── domains/       # domény znalostí
│   ├── entities/      # lidi, firmy, nástroje
│   ├── concepts/      # pojmy a principy
│   ├── sources/       # zpracované zdroje
│   ├── comparisons/   # srovnání X vs Y
│   ├── questions/     # otevřené otázky
│   └── meta/
├── .raw/              # immutable zdrojové dokumenty — nikdy neupravovat
├── .vault-meta/       # mode.json, locks, retrieval chunky
└── _templates/
```

## Konvence

- Každá stránka: YAML frontmatter (`type, title, created, updated, tags, status`)
- Wikilinks `[[Název]]` místo cest — názvy souborů unikátní
- `wiki/index.md` aktualizovat při každém ingestu
- `wiki/log.md` append-only, nový záznam NAHORU

## Methodology mode

Vault deklaruje styl v `.vault-meta/mode.json`: `generic` (default) / `LYT` /
`PARA` / `zettelkasten`. Přepnutí: řekni „switch to PARA" apod. Skills
(ingest, save, autoresearch) mode respektují při zakládání stránek.

## Transport

Plugin preferuje **Obsidian CLI** (Obsidian ≥1.12), fallback na přímé
filesystem operace. Žádný REST plugin ani TLS setup není potřeba. MCP
`obsidian-vault` je třetí, volitelná cesta.

## Migrace vaultu na nový stroj

Vault je obyčejná složka — přenes ji (git repo / rsync / sync služba)
a uprav `VAULT_PATH` ve `<vault>/CLAUDE.md` + cestu v MCP configu.
