# Obsidian vault — structure and conventions

Global vault (`~/vault`) managed by the **claude-obsidian** plugin.

## Structure

```
~/vault/
├── CLAUDE.md          # instructions for Claude: mode, VAULT_PATH, conventions
├── wiki/              # LLM-curated layer
│   ├── hot.md         # ~500-word cache of recent work — read FIRST
│   ├── index.md       # master catalog of all pages
│   ├── log.md         # append-only history (newest on top)
│   ├── overview.md
│   ├── domains/       # knowledge domains
│   ├── entities/      # people, companies, tools
│   ├── concepts/      # concepts and principles
│   ├── sources/       # processed sources
│   ├── comparisons/   # X vs Y comparisons
│   ├── questions/     # open questions
│   └── meta/
├── .raw/              # immutable source documents — never edit
├── .vault-meta/       # mode.json, locks, retrieval chunks
└── _templates/
```

## Conventions

- Every page: YAML frontmatter (`type, title, created, updated, tags, status`)
- Wikilinks `[[Name]]` instead of paths — file names are unique
- Update `wiki/index.md` on every ingest
- `wiki/log.md` append-only, new entry ON TOP

## Methodology mode

The vault declares its style in `.vault-meta/mode.json`: `generic` (default) / `LYT` /
`PARA` / `zettelkasten`. To switch: say "switch to PARA" etc. Skills
(ingest, save, autoresearch) respect the mode when creating pages.

## Transport

The plugin prefers the **Obsidian CLI** (Obsidian ≥1.12), falling back to direct
filesystem operations. No REST plugin or TLS setup is needed. The MCP
`obsidian-vault` is a third, optional path.

## Migrating the vault to a new machine

The vault is an ordinary folder — move it (git repo / rsync / sync service)
and update `VAULT_PATH` in `<vault>/CLAUDE.md` + the path in the MCP config.
