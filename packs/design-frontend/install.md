# Design & Frontend pack — install & update

Installed 2026-10-04, user scope (all projects).

## Plugins (marketplace)

```bash
claude plugin marketplace add pbakaus/impeccable
claude plugin install impeccable@impeccable --scope user

claude plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
claude plugin install ui-ux-pro-max@ui-ux-pro-max-skill --scope user
```

Update: `claude plugin update impeccable@impeccable` (same for ui-ux-pro-max),
or `claude plugin marketplace update <name>` first.

## Skills (copied into ~/.claude/skills/)

| Skill dir | Source repo | Update |
|---|---|---|
| `~/.claude/skills/humanizer` | https://github.com/jooray/humanizer | re-clone, copy SKILL.md + agents/ + scripts/ |
| `~/.claude/skills/taste` | https://github.com/Leonxlnx/taste-skill (`skills/taste-skill/`) | re-clone, copy dir contents |
| `~/.claude/skills/design-motion-principles` | https://github.com/kylezantos/design-motion-principles (`skills/design-motion-principles/`) | re-clone, copy dir contents |

taste-skill repo has more variants (redesign-skill, minimalist-skill, brutalist-skill,
image-to-code-skill, brandkit…) — install on demand the same way.

## Chrome extension

`~/projects/tools/design-md-chrome` (clone of https://github.com/bergside/design-md-chrome).
Load manually: chrome://extensions → Developer mode → Load unpacked → select that folder.
Output DESIGN.md/SKILL.md feeds Impeccable, Stitch MCP (`create_design_system_from_design_md`), or repo vault.

## Academic writing note

`humanizer` (jooray) includes a dedicated Czech/Slovak section — use it for academic
prose too, AFTER content is final. It must never strip legitimate academic hedging or
citations; academic pack rules take precedence on substance, humanizer only touches style.
(Evaluated alternative: matsuikentaro1/humanizer_academic — medical-paper-specific, not adopted.)
