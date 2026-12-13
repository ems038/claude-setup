# graphify — knowledge graph from anything

A skill (`claude/skills/graphify/`) that builds a knowledge graph from any input
(code, docs, papers, images), clusters communities, and generates an HTML
visualization + JSON + audit report + Obsidian notes.

## Usage

```
/graphify <path>            # whole project / folder / file
/graphify . --update        # incremental update (semantic re-extraction)
```

## Output (`graphify-out/` in the target repo)

| File | What it is |
|---|---|
| `graph.html` | interactive graph visualization |
| `graph.json` | nodes + edges (AST entities, concepts, relations) |
| `audit.md` | what was processed, what was skipped |
| `notes/` | Obsidian markdown notes per entity/community |

## How it behaves in a repo

- A hook detects code changes on commit and rebuilds the AST layer automatically
- Rebuild the semantic layer (documents, papers) manually with `/graphify . --update`
- You can version `graphify-out/` (small, text) or gitignore it — it's
  regenerable; versioning makes sense when you want to share the graph with the team

## Relationship to the vault

Graphify notes are compatible with Obsidian — open `graphify-out/notes/`
as part of the vault or ingest them into the wiki (`ingest graphify-out/notes/`).

## Local patch on the upstream skill

`claude/skills/graphify/SKILL.md` is upstream graphify (version in
`.graphify_version`) plus a local head: a rewritten `description`, an
About / Index / Key rules block in lines 1–100, and `# Part 1–5` headings over
the upstream sections (`docs/skill-authoring.md`). After an upstream update
re-apply that head, then run `scripts/check-skill-heads.sh`.
