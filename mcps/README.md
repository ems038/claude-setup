# MCP servery — katalog

Všechny konfigurace jsou v `mcp-servers.json` (API klíče = `REPLACE_ME`).
`setup.sh` tě nechá vybrat, které se mergnou do `~/.claude.json`.

## Bez API klíče

| MCP | K čemu je |
|---|---|
| **chrome-devtools** | Ovládá Chrome přes debug port 9222 — klikání, formuláře, screenshoty, konzole, síť, Lighthouse. Základ pro ladění webů. Chrome spusť s `--remote-debugging-port=9222`. |
| **playwright** | Browser automatizace přes BrowserMCP rozšíření — alternativa k chrome-devtools. |
| **mermaid** | Render a náhled Mermaid diagramů přímo z konverzace. |
| **figma** | Čtení Figma návrhů (OAuth přihlášení při prvním použití). |
| **figma-dev-mode** | Lokální Figma Dev Mode server (`127.0.0.1:3845`) — vyžaduje běžící Figma desktop. |
| **notebooklm** | Google NotebookLM — chat groundovaný na tvých zdrojích, Audio Overviews. První použití: `setup_auth` (login v prohlížeči). |
| **obsidian-vault** | Čtení/zápis/hledání v Obsidian vaultu. Cesta k vaultu je v args — uprav na svou. |
| **semantic-scholar** | Hledání akademických paperů, citace, metadata (Semantic Scholar API). |
| **research-hub** | Download a organizace akademických PDF. Vyžaduje `cargo install rust-research-mcp`. |

## S API klíčem / connection stringem

| MCP | Klíč | K čemu je |
|---|---|---|
| **pinecone-mcp** | `PINECONE_API_KEY` | Vektorová DB — indexy, upsert, dotazy. |
| **postgresql** | `POSTGRES_CONNECTION_STRING` | SQL dotazy nad Postgres (read-only doporučeno). |
| **mysql** | `MYSQL_CONNECTION_STRING` | SQL dotazy nad MySQL. |
| **stitch** | `STITCH_API_KEY` | Google Stitch — generování UI návrhů z textu. |
| **elevenlabs** | `ELEVENLABS_API_KEY` | TTS, klonování hlasu, přepisy, hudba. |
| **runpod** | `RUNPOD_API_KEY` | GPU pody a serverless endpointy — správa cloud výpočtů. |
| **wandb** | `WANDB_API_KEY` | Weights & Biases — runy, artefakty, Weave traces, reporty. |

## Tipy

- Neaktivuj vše najednou — každý MCP přidává tokeny do kontextu. Vybírej podle
  workflow; přidat další je jeden řádek v `~/.claude.json`.
- DB connection stringy dávej read-only uživatele, pokud nepotřebuješ zápis.
- Klíče drž jen v `~/.claude.json` (mimo git) nebo v password manageru.
