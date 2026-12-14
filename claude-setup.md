# claude-setup — reference map

How the setup works: `runme.sh` installs only the base + Claude Code (latest)
and launches `claude`. **Claude drives the rest of the setup** as a conversation
following `CLAUDE.md` (root) — profile, plugins, MCP, personalization, modules.

## FLOW

```
./runme.sh
   └── prerequisites (git, jq, node) + Claude Code CLI → launches claude
        └── Claude (per CLAUDE.md) asks:
            0. install packages? (packages/Brewfile | packages-linux.sh)
            1. PROFILE: standard × power (Obsidian + graphify + caveman + hooks)
            2. PLUGINS: multiselect with descriptions
               (power auto-includes the Obsidian bundle — informed, not asked)
            2b. caveman intensity (if installed): lite/full/ultra/off + savings %,
                persisted to ~/.config/caveman/config.json → always-on every session
            3. MCP: multiselect with descriptions + keys → merge into ~/.claude.json
               (module MCPs come with their module — informed, not asked)
            4. PERSONALIZATION: name, language, rules → generates ~/.claude/CLAUDE.md
            4b. status bar (elements + bar style)
            4c. accuracy hooks: install ~/.claude/hooks + wire settings.json
            5. LATEX module? (install + rules)
            6. ACADEMIC module? (tone + PRISMA + thesis + academic MCPs, as one bundle)
            7. context management (power): project vaults (sync or repo mode)
            8. summary + verification
```

## Modules (opt-in, installed as a unit)

Pick a module and its whole bundle installs together. The installer is
**informed** of what comes with it, not asked item by item — say so if you want
to change something.

| Module | What installs with it |
|---|---|
| **Obsidian / Power** | plugins: claude-obsidian, graphify, caveman (intensity asked, persisted always-on) · `~/vault` skeleton · memory + graphify rules |
| **Academic** | rules (academic tone, ISO 690, Q1/Q2) + PRISMA 2020 + thesis-structure · MCP: semantic-scholar, research-hub, notebooklm |
| **LaTeX** | MacTeX (or texlive) toolchain + `.tex` working rules |

## Repo map

| Path | Contents |
|---|---|
| `runme.sh` | bootstrap: base + Claude Code, then hands control to Claude |
| `CLAUDE.md` | onboarding instructions for Claude (interview, step by step) |
| `packages/Brewfile` | macOS packages, latest versions |
| `packages/packages-linux.sh` | Debian/Ubuntu equivalent, asks by group |
| `profiles/standard.md` | minimal rules — base of the user's CLAUDE.md |
| `profiles/power.md` | full architecture: vaults+indexes, graphify, caveman, Definition of Done, TDD, enforcement hooks, agent rules |
| `mcps/README.md` | catalog of 16 MCPs: descriptions + required keys |
| `mcps/mcp-servers.json` | sanitized configs (REPLACE_ME) |
| `packs/latex/` | install.md (per OS) + rules.md (.tex working rules) |
| `packs/academic/` | rules.md (academic tone, ISO 690, Q1/Q2) + prisma.md (PRISMA 2020) + thesis-structure.md (institution-neutral thesis/dissertation structure, ISO 7144/690/214 — adapt to your institution) |
| `packs/context-management/` | obsidian.md (vault structure) + graphify.md |
| `packs/agent-governance/` | rules.md (constitution), agents/ (roles), skills/phase-run (manager runs agent sessions), bin/ (agent-spawn, agent-send, agent-merge, agent-board, agent-tmux, agent-meter), workflows/paper-review.js, plugins/agent-governor (mod: guards, agent-board and overview panes), TEAM/, install.sh + install.md |
| `claude/` | settings.template.json, statusline.sh, hooks/, commands/, skills/ (chrome-debug, graphify) — head contract `docs/skill-authoring.md`, lint `scripts/check-skill-heads.sh` |
| `claude/hooks/` | enforcement + memory hooks (secret-scan, vault-commit-guard, pre-compact reminder, session-load) |

## Plugins (for interview step 2)

| Plugin | Marketplace | Description |
|---|---|---|
| context7 | claude-plugins-official | up-to-date library docs instead of the model's stale memory |
| code-review | claude-plugins-official | /code-review diff/PR — bugs, simplifications |
| github | claude-plugins-official | PR/issue integration |
| superpowers | claude-plugins-official | workflow discipline: brainstorming, TDD, plans, verification |
| frontend-design | claude-plugins-official | higher-quality frontend output |
| security-guidance | claude-plugins-official | security guidance |
| pyright-lsp / typescript-lsp | claude-plugins-official | language servers |
| claude-md-management | claude-plugins-official | audit and maintain CLAUDE.md |
| code-simplifier | claude-plugins-official | code-simplification agent (Definition of Done step) |
| huggingface-skills | claude-plugins-official | HF Hub: datasets, jobs, training |
| stripe | claude-plugins-official | Stripe integration best practices |
| ralph-loop | claude-plugins-official | autonomous loop |
| claude-obsidian | AgriciDaniel/claude-obsidian | vault memory: /save, wiki, autoresearch (Obsidian module) |
| caveman | JuliusBrussee/caveman | terse communication (~75% fewer tokens) (Obsidian module) |

## Accuracy rules (power profile)

Baked into the generated CLAUDE.md and enforced by hooks:

- **Definition of Done** (binding order): executable goal first → implement+tests →
  one gate at the end of the run (verify → simplifier → one fresh-context reviewer, security
  only for sensitive changes, ≤ 3 rounds) → commit on a feature branch → acceptance = merge.
  Bounds: rounds + story points, never turn limits.
- **TDD contract**: test-first (RED→GREEN→REFACTOR), fix the code not the test,
  show test output before "done".
- **Commit = vault update** (blocking guard): project changes → project vault log + index; cross-project → ~/vault/wiki.
- **Enforcement hooks**: secret-scan blocks pushes with secrets; vault-commit-guard blocks
  commits without a vault log entry; session-load loads memory (capped); pre-compact reminder.
- **Progress visibility**: downloads/long jobs stream live progress; never buffer
  through tail.

## After setup (manual)
1. `claude` login, `gh auth login`
2. API keys (`REPLACE_ME` in `~/.claude.json`) — the setup prints which ones
3. Vault: "set up wiki" (power profile)
