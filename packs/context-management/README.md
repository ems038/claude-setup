# Context management — persistentní paměť pro Claude

Claude Code si mezi sessions nepamatuje. Tenhle setup to řeší třemi vrstvami:

```
┌─────────────────────────────────────────────────────┐
│ 1. GLOBÁLNÍ VAULT  ~/vault        (Obsidian wiki)   │
│    „second brain" napříč projekty — /save, /wiki,   │
│    autoresearch, wiki-query. Viz obsidian.md        │
├─────────────────────────────────────────────────────┤
│ 2. PROJEKTOVÉ VAULTY  <repo>/vault/                 │
│    architektura, decisions, gaps — verzované        │
│    přímo v repu projektu                            │
├─────────────────────────────────────────────────────┤
│ 3. GRAPHIFY  <repo>/graphify-out/                   │
│    knowledge graph z kódu/dokumentů — komunity,     │
│    HTML vizualizace, Obsidian notes. Viz graphify.md│
└─────────────────────────────────────────────────────┘
```

## Proč to funguje

- **hot.md** (~500 slov) se čte první — levný vstup do kontextu
- **index.md** = katalog stránek — Claude drilluje jen kam potřebuje
- **log.md** = append-only historie operací
- Wikilinks `[[...]]` propojují poznatky; Obsidian je zobrazí jako graf

## Setup

1. Nainstaluj plugin `claude-obsidian` (setup.sh krok 4, marketplace
   `AgriciDaniel/claude-obsidian`)
2. Vytvoř vault: v Claude řekni `set up wiki` nebo `/wiki` — plugin
   scaffolduje strukturu z jednovětého popisu
3. Volitelně MCP `obsidian-vault` (přímé čtení/zápis) — cestu v args
   nasměruj na svůj vault
4. V projektech: `mkdir vault` v rootu repa, commituj — Claude do něj
   ukládá decisions přes `/save`

## Denní workflow

- `save this` / `/save` → uloží odpověď/analýzu do wiki
- `what do you know about X` → wiki-query čte hot → index → stránky
- `ingest <soubor|url>` → rozřeže zdroj na entity/koncepty do wiki
- `/autoresearch <téma>` → autonomní výzkumná smyčka, výstup do wiki
- `lint the wiki` → health check (orphany, mrtvé linky)
