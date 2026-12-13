# Context management — persistent memory for Claude

Claude Code doesn't remember between sessions. This setup solves that with three layers:

```
┌─────────────────────────────────────────────────────┐
│ 1. GLOBAL VAULT  ~/vault          (Obsidian wiki)   │
│    "second brain" across projects — /save, /wiki,   │
│    autoresearch, wiki-query. See obsidian.md        │
├─────────────────────────────────────────────────────┤
│ 2. PROJECT VAULTS  <repo>/vault/                    │
│    one canonical layout: raw/ wiki/ output/ +       │
│    _index.md, log.md — versioned in the repo.       │
│    See repo-vault.md                                │
├─────────────────────────────────────────────────────┤
│ 3. GRAPHIFY  <repo>/graphify-out/                   │
│    knowledge graph from code/docs — communities,    │
│    HTML visualization, Obsidian notes. See graphify.md│
└─────────────────────────────────────────────────────┘
```

## Why it works

- **hot.md** (~500 words) is read first — a cheap entry point into context
- **index.md** = catalog of pages — Claude drills down only where it needs to
- **log.md** = append-only history of operations
- Wikilinks `[[...]]` connect findings; Obsidian displays them as a graph

## Setup

1. Install the `claude-obsidian` plugin (setup.sh step 4, marketplace
   `AgriciDaniel/claude-obsidian`)
2. Create a vault: in Claude say `set up wiki` or `/wiki` — the plugin
   scaffolds the structure from a one-sentence description
3. Optionally the MCP `obsidian-vault` (direct read/write) — point its args
   path at your vault
4. In projects: run `/new-project` (or just `vault-scaffold <repo>`, symlinked
   from `scripts/vault-scaffold` to `~/.local/bin/`) — it creates the canonical
   project vault from `templates/repo-vault/` (spec: `repo-vault.md`, v2 modes); never create
   it by hand. Commit it with the code

## Daily workflow

- `save this` / `/save` → save the answer/analysis into the wiki
- `what do you know about X` → wiki-query reads hot → index → pages
- `ingest <file|url>` → split a source into entities/concepts in the wiki
- `/autoresearch <topic>` → autonomous research loop, output into the wiki
- `lint the wiki` → health check (orphans, dead links)
