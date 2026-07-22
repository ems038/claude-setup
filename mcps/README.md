# MCP servers — catalog

All configurations live in `mcp-servers.json` (API keys = `REPLACE_ME`).
`setup.sh` lets you pick which ones get merged into `~/.claude.json`.

## No API key

| MCP | What it's for |
|---|---|
| **chrome-devtools** | Controls Chrome via debug port 9222 — clicking, forms, screenshots, console, network, Lighthouse. The foundation for web debugging. Start Chrome with `--remote-debugging-port=9222`. |
| **playwright** | Browser automation via the BrowserMCP extension — an alternative to chrome-devtools. |
| **mermaid** | Render and preview Mermaid diagrams directly from the conversation. |
| **figma** | Read Figma designs (OAuth sign-in on first use). |
| **figma-dev-mode** | Local Figma Dev Mode server (`127.0.0.1:3845`) — requires a running Figma desktop app. |
| **notebooklm** | Google NotebookLM — chat grounded on your sources, Audio Overviews. First use: `setup_auth` (browser login). |
| **obsidian-vault** | Read/write/search in an Obsidian vault. The vault path is in args — set it to your own. |
| **semantic-scholar** | Search academic papers, citations, metadata (Semantic Scholar API). |
| **research-hub** | Download and organize academic PDFs. Requires `cargo install rust-research-mcp`. |

## With an API key / connection string

| MCP | Key | What it's for |
|---|---|---|
| **pinecone-mcp** | `PINECONE_API_KEY` | Vector DB — indexes, upsert, queries. |
| **postgresql** | `POSTGRES_CONNECTION_STRING` | SQL queries against Postgres (read-only recommended). |
| **mysql** | `MYSQL_CONNECTION_STRING` | SQL queries against MySQL. |
| **stitch** | `STITCH_API_KEY` | Google Stitch — generate UI designs from text. |
| **elevenlabs** | `ELEVENLABS_API_KEY` | TTS, voice cloning, transcriptions, music. |
| **runpod** | `RUNPOD_API_KEY` | GPU pods and serverless endpoints — cloud compute management. |
| **wandb** | `WANDB_API_KEY` | Weights & Biases — runs, artifacts, Weave traces, reports. |

## Tips

- Don't enable everything at once — each MCP adds tokens to the context. Pick
  based on your workflow; adding another is a single line in `~/.claude.json`.
- For DB connection strings, use a read-only user unless you need write access.
- Keep keys only in `~/.claude.json` (outside git) or in a password manager.
