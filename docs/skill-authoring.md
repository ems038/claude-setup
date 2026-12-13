# Skill authoring — head contract

## About

How we write skills, commands and agents so their most important content
survives the way Claude Code loads them. Applies to everything in
`claude/skills/`, `claude/commands/`, `packs/*/agents/` and to private skills
in `~/.claude/` (e.g. the Orion ones). Checked by `scripts/check-skill-heads.sh`.

## Index

| Section | What it covers |
|---|---|
| Key rules | the head contract — what must sit in lines 1–100 |
| How Claude Code loads skills | facts from the official docs that motivate the contract |
| Head template | copy-paste skeleton |
| Upstream skills | how to keep the head on vendored skills (graphify) |
| Lint | running the check |

## Key rules

1. Lines 1–100 hold `## About` (2–5 lines: what, when, output), `## Index`
   (self-describing: every entry says what the section covers / when to read
   it) and `## Key rules` (standing rules, compact, with § references).
   Agents use `## Role rules` + `## Output contract` instead of Key rules.
2. The rest of the file stays as detail, grouped under `# Part X — …` headings
   that match the Index categories. Do not duplicate detail in the head —
   summarize and point to the section.
3. Write rules as standing instructions ("always / never"), not one-time steps:
   the skill file is not re-read on later turns.
4. Frontmatter starts on line 1. `description` leads with the key use case;
   `description` + `when_to_use` ≤ 1,536 characters.
5. Commands get frontmatter too (`description`, `argument-hint`).
6. Aim for < 500 lines; move long reference material into sibling files
   (`reference.md`, `examples.md`) linked from the Index.
7. Short files (≤ 100 lines) still need About / Index / Key rules if they are
   skills; short commands and agents fit entirely in the head already.

## How Claude Code loads skills

Source: code.claude.com/docs/en/skills (checked 2026-10-09).

- Session start: only `description` (+ `when_to_use`) is in context, truncated
  at 1,536 characters in the skill listing.
- On invocation: the whole `SKILL.md` body loads and stays in context; it is
  not re-read later.
- After auto-compaction: the most recent invocation of each skill is
  re-attached, **only the first 5,000 tokens** of each (≈ 20 kB, ~230–360
  lines), within a combined 25,000-token budget filled from the most recently
  invoked skill — older skills can drop out entirely.
- Recommendation: keep `SKILL.md` under 500 lines; supporting files load only
  when needed; scripts execute without loading.
- Our 100-line head is stricter than the 5k-token cut on purpose: it survives
  compaction with margin and is what a quick `head`/partial read sees.

## Head template

```markdown
---
name: <name>
description: <key use case first>. Use when <triggers>.
---

# <name>

## About
<what it does, when, what it outputs>

## Index
| Part | Sections | Read when |
|---|---|---|
| A <category> | <exact section titles> | <situation> |

## Key rules (standing — apply for the whole task)
- <rule> — §<section>

# Part A — <category>
## <existing section>
```

## Upstream skills

Vendored skills (graphify) get the head block and `# Part` headings as a local
patch; the About notes it. After an upstream update re-apply the patch, then
run the lint.

## Lint

`scripts/check-skill-heads.sh` (no args = every skill, command and agent in
this repo; or pass files, e.g. `~/.claude/skills/*/SKILL.md`). Exit 1 on a
broken contract; files over 500 lines only warn.
