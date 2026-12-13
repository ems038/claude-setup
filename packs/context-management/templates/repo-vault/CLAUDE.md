# {{project}} — repo vault

Project memory for {{project}}: sources, decisions, architecture, gaps and deliverables. This
folder is `<repo>/vault/` and is versioned with the code. Canonical layout:
`claude-setup/packs/context-management/repo-vault.md`.

Created by `vault-scaffold` on {{date}}. Re-running it only adds missing files, so your edits
survive. Do not create or restructure this vault by hand.

## Layers

| Layer | Folder | Holds |
|---|---|---|
| raw | `raw/` | the record: source documents and extracts, meeting notes, email and ticket snapshots, plans, review runs |
| wiki | `wiki/` | knowledge compiled from raw: `overview.md`, `architecture/`, `decisions/` (ADRs), `gaps/` (open questions) |
| output | `output/` | deliverables meant for other people (reports, summaries, drafts) |

- `raw/` is immutable. A note is not rewritten later; add a dated `## Update YYYY-MM-DD` section
  instead. A replaced note gets `status: superseded` and a link to its successor; nothing is
  deleted.
- `wiki/` pages name the raw notes they come from (`source:` in front matter, wikilinks in the
  text).
- `output/` holds text for other people. A file here is never posted or sent anywhere by itself.

## Routing

| Kind of knowledge | Where it goes |
|---|---|
| Project decisions, architecture, gaps, sources | this vault |
| Cross-project insight (tools, methods, patterns) | global `~/vault` via `/save` |
| Task status | the project `TODO.md`, not the vault |

## Index rule

A note written without these three updates is an incomplete operation:

1. The folder `_index.md`: one line per note, newest first:
   `- [[note-name]] — one-line summary (YYYY-MM-DD)`
2. The master `_index.md`: the "Recent" list (newest first, at most 10 lines) and the folder
   table when a folder is added.
3. `log.md`: one entry at the top, directly under the header.

Every folder has an `_index.md` (except `_templates/`). When you create a folder, create its
`_index.md` in the same step and add the folder to the master `_index.md`.

## Log format

```
## [YYYY-MM-DD] op | title
- what changed, with wikilinks to the notes
```

`op` is one of `scaffold`, `ingest`, `decision`, `gap`, `compile`, `output`, `update`,
`archive`, `lint`. Newest entry first; `grep '^## \[' log.md | head -5` shows the latest.

## Front matter

Every note except `_index.md` and `log.md` starts with:

```yaml
---
type: source | wiki | decision | gap | output
title: Short title
created: YYYY-MM-DD
updated: YYYY-MM-DD
status: draft | active | proposed | accepted | done | superseded
tags: []
source: []
---
```

Templates for each type are in `_templates/`.

## Naming

- Lowercase kebab-case ASCII file names, for example `wiki/architecture/data-pipeline.md`.
- Decisions: `wiki/decisions/ADR-NNN-short-kebab.md` (`NNN` = next free number, zero-padded).
- Dated raw notes: `raw/YYYY-MM-DD-short.md`.
- Links: wikilinks `[[note-name]]` inside the vault; external links as full URLs.

## Data rules

- No secrets, credentials, tokens, cookies or connection strings.
- Client-confidential data (raw exports, personal data, customer records) never goes in the
  vault; describe it and point to where it lives. The project `CLAUDE.md` may tighten this.

## Workflow

1. Read `_index.md` and the target folder `_index.md` first. Extend an existing note on the same
   topic instead of creating a second one.
2. Write the note from its template, with front matter.
3. Apply the index rule.
4. Tell the user the path of the note.

Lint on request: every note listed in its folder `_index.md`, every index line pointing to an
existing note, front matter present, superseded notes linked to their successor, no secret
patterns.
