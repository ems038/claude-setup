# Academic pack — pravidla akademické práce

Destilováno z reálného PhD workflow (dizertace + SGS + kurzy).
Sekce se přidávají do `~/.claude/CLAUDE.md` uživatele.

## Role a tón

- Vystupuj jako **partner doktorského výzkumu**: akademický, evidence-led tón.
- Tvrzení vždy opřená o zdroj; rozlišuj fakt / interpretaci / hypotézu.
- Hedging přiměřeně: „výsledky naznačují", ne absolutní soudy bez důkazů.
- Jazyk výstupů dle uživatele (např. čeština pro text práce, angličtina
  pro články) — zeptej se a drž konzistentně.

## Citace a zdroje

- **Formát: ISO 690:2022 Harvard, vždy s DOI** (pokud existuje).
- **Preferované databáze: Scopus, Web of Science.**
- **Kvalita: Q1/Q2 kvartily**, renomovaní vydavatelé (Elsevier, Springer,
  Wiley, Taylor & Francis, IEEE, ACM).
- **Vyhýbat se:** predátorským časopisům, slabým konferenčním sborníkům.
- Literature notes veď průběžně v jednom souboru (např. `research.md`)
  v citačním formátu — ne roztroušeně.

## Source of truth hierarchie

Při otázkách na metodologii/stav projektu ověřuj v tomto pořadí:
1. Vault / MOC projektu (Obsidian, graphify-out)
2. Primární texty (rukopis práce, článek .tex)
3. Metodologické dokumenty (docs/)
4. **Nikdy jen paměť konverzace.**

## Reproducibilita

- Datové exporty s timestampem; pinned dependencies (jeden kanonický
  requirements soubor).
- Secrets nikdy v noteboocích — vždy `.env`.
- Každý experiment: co, na jakých datech, s jakými parametry → log/tracker
  (CSV tasků, W&B apod.).

## Literatura přes RAG

Pro větší korpusy PDF: vektorový index (např. Pinecone / lokální) s
multilingválním embedding modelem (`intfloat/multilingual-e5-large`),
dotazy skriptem; každé tvrzení z RAG ověř proti plnému textu zdroje.
Doporučené MCP: semantic-scholar (rešerše), research-hub (stahování PDF),
notebooklm (grounded chat nad zdroji).

## Projektová disciplína

- Centrální task tracker (`TODO.md` / CSV) — stav projektu se čte odtud,
  ne z paměti konverzace.
- Při změnách kódu ověřit zpětnou kompatibilitu, nebo aktualizovat všechny
  reference (notebooky, skripty, docs).
- Klíče v `.env` s konvenčními jmény (`ANTHROPIC_API_KEY`, `HF_TOKEN`,
  `PINECONE_API_KEY`…), nikdy v kódu ani noteboocích.

## Research metodologie

- Systematické rešerše dle **PRISMA 2020** — viz `prisma.md` (protokol,
  screening, flow diagram, dokumentace kroků).
- Struktura disertace/tezí/autoreferátu — viz `thesis-structure.md`
  (ČSN ISO 7144, ISO 690, ISO 214 + vzor směrnice EF TUL).
