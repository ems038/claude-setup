# claude-setup

An importable **Claude Code** setup where Claude itself drives the
configuration as a conversation: profile (standard × power), plugins, MCP
servers, personalized rules, and optional modules (LaTeX, Academic). The
script installs only the minimum — Claude works out the rest with you.

## Quickstart

```bash
git clone https://github.com/ems038/claude-setup.git
cd claude-setup
./runme.sh          # installs the base + Claude Code and launches it
# in Claude: "run setup"
```

## What you get

- **Interview setup** — Claude asks (all/none/individually) and explains what
  each choice is for; nothing is installed without your consent.
- **2 profiles**: `standard` (clean Claude Code) × `power` (Obsidian-for-Claude
  vaults + graphify + caveman + Definition-of-Done pipeline + enforcement hooks).
- **Opt-in modules** — pick a module and its whole bundle installs as a unit;
  you're only informed, not asked per item:
  - **Obsidian/Power** → claude-obsidian + graphify + caveman plugins
    (setup asks your caveman intensity — lite/full/ultra — and persists it so
    it's on in every session), and a `~/vault` skeleton (project vaults: sync or repo mode).
  - **Academic** → academic tone + PRISMA 2020 research workflow + thesis
    structure, plus the semantic-scholar / research-hub / notebooklm MCPs.
  - **LaTeX** → MacTeX toolchain + `.tex` working rules.
- **Catalog of 16 MCP** servers with descriptions and required keys.
- **Accuracy rules** — Definition of Done (executable goal → TDD → one gate at the end
  of the run → commit on a feature branch → acceptance = merge), commit=vault-update, and
  deterministic enforcement hooks (secret-scan on push, session memory
  load, vault-commit-guard, pre-compact reminder).
- **Latest versions** of everything — no pins.

Detailed map and flow: **[claude-setup.md](claude-setup.md)**

## Philosophy

1. **Choose, don't install everything** — every MCP/plugin costs context tokens.
2. **Memory outside context** — vaults with indexes, not endless sessions.
3. **Secrets out of git** — configs use `REPLACE_ME`; keys live only in `~/.claude.json`.
4. **Large data out of git** — HuggingFace datasets; git holds only code.
5. **Don't crash the machine** — heavy processes run sequentially, with memory limits.
6. **Enforce, don't just advise** — rules that matter are backed by hooks.

## Personalization

The setup asks you for your name, preferred response language, and (for the
Academic module) your institution — nothing personal is hardcoded in this repo.
