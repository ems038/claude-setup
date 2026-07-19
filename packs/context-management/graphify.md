# graphify — knowledge graph z čehokoli

Skill (`claude/skills/graphify/`) který z libovolného vstupu (kód, docs,
papery, obrázky) postaví knowledge graph, clusteruje komunity a vygeneruje
HTML vizualizaci + JSON + audit report + Obsidian notes.

## Použití

```
/graphify <cesta>            # celý projekt / složka / soubor
/graphify . --update         # inkrementální update (semantic re-extraction)
```

## Výstup (`graphify-out/` v cílovém repu)

| Soubor | Co je |
|---|---|
| `graph.html` | interaktivní vizualizace grafu |
| `graph.json` | uzly + hrany (AST entity, koncepty, vztahy) |
| `audit.md` | co bylo zpracováno, co přeskočeno |
| `notes/` | Obsidian markdown poznámky per entita/komunita |

## Jak se chová v repu

- Hook detekuje změny kódu při commitu a přestaví AST vrstvu automaticky
- Sémantickou vrstvu (dokumenty, papery) přestavíš ručně `/graphify . --update`
- `graphify-out/` můžeš verzovat (malé, text) nebo gitignorovat — je
  regenerovatelný; verzování dává smysl, když chceš graf sdílet s týmem

## Vztah k vaultu

Graphify notes jsou kompatibilní s Obsidianem — otevři `graphify-out/notes/`
jako součást vaultu nebo je ingestni do wiki (`ingest graphify-out/notes/`).
