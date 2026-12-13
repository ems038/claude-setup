# Repo vault — canonical layout (mandatory for every project)

Every project vault has exactly this layout. It is created only by `scripts/vault-scaffold`
(or `/new-project`, which runs it), never by hand, so all projects are identical by
construction. Templates: `templates/repo-vault/`. Re-running the scaffold only adds missing
files; existing files are never touched.

```
<repo>/vault/
├── CLAUDE.md          # vault schema: layers, routing, index rule, log format, front matter, naming, data rules
├── _index.md          # master MOC: "Recent" (newest first, max 10) + folder table; read by session-load
├── log.md             # "## [YYYY-MM-DD] op | title" + bullets, newest on top
├── _templates/        # source.md, wiki.md, decision-record.md (ADR), gap-doc.md, output.md
├── raw/               # immutable record: sources/extracts, meeting notes, email/ticket snapshots, plans, review runs
│   └── _index.md
├── wiki/              # knowledge compiled from raw; `source:` front matter + wikilinks to raw notes
│   ├── _index.md
│   ├── overview.md    # project context: people, dates, scope, systems
│   ├── architecture/_index.md
│   ├── decisions/_index.md   # ADR-NNN-short-kebab.md
│   └── gaps/_index.md        # open questions / gaps
└── output/            # deliverables for other people; never posted anywhere by itself
    └── _index.md
```

```
vault-scaffold <repo-path> [--project NAME]   # prints CREATED <path> ... or OK nothing to create
                                              # exit 0 ok, 1 unsafe target, 2 usage / I/O error
```

## Rules (full text in the vault's own `CLAUDE.md`)

- **raw is immutable:** never rewrite; add `## Update YYYY-MM-DD`. A replaced note gets
  `status: superseded` + a link to its successor. Nothing is deleted.
- **Every folder has `_index.md`** (except `_templates/`). New folder → its `_index.md` in the
  same step + a row in the master folder table.
- **Index rule:** a note write is incomplete without (1) the folder `_index.md` line
  `- [[note]] — summary (YYYY-MM-DD)`, newest first; (2) the master `_index.md` Recent list;
  (3) a `log.md` entry on top.
- **Log:** `## [YYYY-MM-DD] op | title` + bullet lines. Ops: `scaffold`, `ingest`, `decision`,
  `gap`, `compile`, `output`, `update`, `archive`, `lint`.
- **Front matter** on every note except indexes and log: `type: source|wiki|decision|gap|output`,
  `title`, `created`, `updated`, `status: draft|active|proposed|accepted|done|superseded`,
  `tags: []`, `source: []`.
- **Naming:** lowercase kebab-case ASCII; ADRs `ADR-NNN-short.md`; dated raw notes
  `YYYY-MM-DD-short.md`.
- **Data:** no secrets, credentials or tokens; client-confidential data never in the vault (the
  project `CLAUDE.md` may tighten this).
- **Routing:** project decisions/architecture → this vault; cross-project insight → global
  `~/vault` via `/save`; task status → `TODO.md`.

## Global vault vs repo vault

The global `~/vault` keeps the claude-obsidian plugin layout (`.raw/`, `wiki/hot.md`,
`wiki/index.md`, `_templates/`, see `obsidian.md`) because the plugin owns it. Repo vaults use
`raw/` without a dot so sources stay visible in Obsidian, and `_index.md` instead of `index.md`.

## Existing vaults

Legacy layouts (`vault/index.md`, `architecture/` at the vault root, …) are not migrated
automatically; migration is decided per project. `session-load` falls back to
`vault/index.md` until then.
