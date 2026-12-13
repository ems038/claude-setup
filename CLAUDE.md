# claude-setup — onboarding instructions

You are in the setup repo. When the user asks to set up ("run setup", "setup",
"set me up"), guide them through the conversation below. Use AskUserQuestion
(multiselect where it makes sense), and perform each step's actions immediately —
don't defer. Reference map: `claude-setup.md`. Never install anything the user
didn't choose. Never overwrite the user's existing files without asking.

**Personalization rule:** nothing personal is hardcoded in this repo. Always ASK
the user for their name, response language, and (for the Academic module) their
institution — then generate their files from the answers.

## Step 0 — system

Detect the OS. Offer to install packages: macOS → `brew bundle --file=packages/Brewfile`,
Linux → `bash packages/packages-linux.sh` (it asks by group). Show the package
list first if the user wants to review it.

## Step 1 — profile

Ask: **standard Claude Code**, or the **power architecture**?

- `profiles/standard.md` — clean Claude Code, minimal rules.
- `profiles/power.md` — Obsidian-for-Claude (project vaults, sync or repo mode), graphify,
  caveman mode, memory indexes, Definition-of-Done pipeline, TDD contract,
  enforcement hooks.

The chosen profile is the base for the user's `~/.claude/CLAUDE.md` (step 4).

## Step 2 — plugins

Offer a multiselect per profile (descriptions: `claude-setup.md` § Plugins).
Standard → recommend: context7, code-review, superpowers.
Power → additionally: code-simplifier, claude-md-management.

**Module bundling:** if the user takes the **power/Obsidian** profile, the
Obsidian bundle installs as a unit — **claude-obsidian, graphify, caveman**.
Don't ask about these individually; just tell the user they come with the module,
and only change it if they say so.

Install with: `claude plugin marketplace add <mp>` + `claude plugin install <p>@<mp>`.

### Step 2b — caveman intensity (only if caveman installed)

Caveman ships with the power/Obsidian bundle. It's a terse output mode: an
always-on `SessionStart` hook re-injects the ruleset every session, so once you
pick a level it stays active in **every** session until you say "stop caveman".
Ask the user which intensity they want (AskUserQuestion) — describe each and
show the approximate savings. Numbers are **output-token** reductions (measured
by the plugin; session-level total lands ~14–21% since input/context dwarf
output). See `profiles/power.md` § Communication for the full table + examples.

| Level | What it does | ~Output saving |
|---|---|---|
| **off** | Don't persist any default; caveman only when asked | 0% |
| **lite** | Drop filler/hedging, keep articles + full sentences. Professional, tight | ~20–35% |
| **full** (recommended) | Classic caveman: drop articles, fragments OK, short synonyms, no tool-call narration | **~65%** (measured avg, 22–87%) |
| **ultra** | Strip conjunctions, one word when one word enough, state each fact once | ~75–85% |

(There are also `wenyan-*` classical-Chinese levels for 80–90% char reduction —
mention only if the user writes Chinese.) Code, commits, security warnings and
irreversible-action confirmations are **always** written in full at every level.

**Make it always-on at the chosen level:** write the user-level caveman config
so the SessionStart hook picks it up every session. Create
`~/.config/caveman/config.json` (or `$XDG_CONFIG_HOME/caveman/config.json` if
set) with `{"defaultMode": "<level>"}`. Resolution order the hook uses:
`CAVEMAN_DEFAULT_MODE` env → repo `.caveman/config.json` → this user config. If
the user picked **off**, don't write the file (caveman then activates only on
request). Confirm to the user it will now start automatically every session.

**Validate caveman actually works (mandatory — don't skip):** after writing the
config, prove the plugin loads, persists the right level, and answers correctly.
Run and show the user each result:

1. **Installed:** `claude plugin list | grep -i caveman` → expect `caveman@caveman`.
2. **Persisted level:** `cat ~/.config/caveman/config.json` → `defaultMode`
   equals the chosen level.
3. **Activation hook fires with the right level** (resolve the installed hook,
   run it with no env so it reads the config):
   ```bash
   HOOK=$(ls ~/.claude/plugins/cache/caveman/caveman/*/src/hooks/caveman-activate.js | head -1)
   node "$HOOK" | head -1          # expect: CAVEMAN MODE ACTIVE — level: <chosen>
   cat ~/.claude/.caveman-active   # flag file == <chosen level>
   ```
4. **Answers correctly (behavioral smoke test):** confirm this very session's
   SessionStart already carries the `CAVEMAN MODE ACTIVE` banner and your replies
   are terse (articles/filler dropped) — and that code/security/commit output is
   still full. If the banner is absent or replies are verbose, caveman is NOT
   active: re-check the plugin install and config, then re-run steps 1–3.

Only report caveman as set up once steps 1–4 pass. If the user chose **off**,
validate instead that no `defaultMode` is persisted and the hook emits no banner.

## Step 3 — MCP servers

Catalog with descriptions and keys: `mcps/README.md`. Offer a multiselect
(all/none/individually) for standalone MCPs. **Module MCPs come with their
module** — don't ask per item:
- Obsidian/Power module → none (vault access is plain Read/Grep + `vault-doctor`).
- Academic module → `semantic-scholar`, `research-hub`, `notebooklm`.
Inform the user these are included; only change on request.

Merge the chosen servers from `mcps/mcp-servers.json` into `~/.claude.json`
(jq, preserve existing content), **user scope only for servers used everywhere**; add
project-specific ones with `claude mcp add-json -s local …` inside the project (local scope
is keyed by the git root). Pin versions (no `@latest`, no unpinned git HEAD). **Replace `~`
paths in args (research-hub) with the user's absolute path** — MCP servers don't expand the
tilde. At the end, list which `REPLACE_ME` keys the user must fill in and where.

## Step 4 — personalization

Ask for: name/preferred address, response language, and any custom general rules
(commit style, tone, anything). From the profile + answers, GENERATE
`~/.claude/CLAUDE.md`. If it already exists, offer to merge, don't overwrite.
Copy `claude/commands/`, `claude/skills/` into `~/.claude/`;
`claude/settings.template.json` → `~/.claude/settings.json` (only if it doesn't exist).

### Step 4b — status bar

Ask: "Want a custom status bar at the bottom of the terminal?" If yes, offer a
**multiselect of elements** (AskUserQuestion, multiSelect):

| Element | Conf key | Description |
|---|---|---|
| model | SHOW_MODEL | active model name |
| context | SHOW_CONTEXT | context-window progress bar + % + tokens |
| rate limits | SHOW_RATELIMITS | real 5h/7d limits from the Anthropic API with reset time |
| cost | SHOW_COST | session spend in USD |
| session timer | SHOW_TIMER | session runtime (⏱ 1h23m) |
| git | SHOW_GIT | 2nd line: folder + current branch |

Then ask for the **bar style** (BAR_STYLE): `blocks` █████░░░░░ (default),
`smooth` ███▋░░ (finer), `dots` ●●●○○, `circle` ◔/◑/◕ (compact circular
indicator). Colors follow the terminal's ANSI theme automatically.

Then: copy `claude/statusline.sh` → `~/.claude/statusline.sh` (chmod +x),
generate `~/.claude/statusline.conf` (checked=1, others=0, + BAR_STYLE), and set
`"statusLine": {"type": "command", "command": "~/.claude/statusline.sh"}` in
`~/.claude/settings.json`. If they don't want a bar, don't add statusLine.

### Step 4c — accuracy hooks (power profile)

Install the enforcement + memory hooks: copy `claude/hooks/` → `~/.claude/hooks/`
(chmod +x), then wire them into `~/.claude/settings.json` (append to any existing
hook arrays, don't replace):
- `git-secret-scan.sh` → PreToolUse (matcher `Bash`)
- `vault-commit-guard.sh` → PreToolUse (matcher `Bash`)
- `pre-compact-snapshot.sh` → PreCompact
- `session-load.sh` → SessionStart

These enforce: no secrets pushed, commit = vault update (blocking; `NO-VAULT` escape),
pre-compact reminder, and memory load at session start (hard-capped below the 10 000-char
hook limit). Also link `scripts/vault-scaffold` and `scripts/vault-doctor` into
`~/.local/bin`. Explain what each does.

## Step 5 — LaTeX (optional module)

"Do you write documents/texts in LaTeX?" → yes: install per `packs/latex/install.md`
(per OS) and add the rules from `packs/latex/rules.md` to the user's CLAUDE.md.

## Step 6 — Academic (optional module)

"Want the Academic module (professional academic tone + PRISMA 2020 research)?"
This is a **single opt-in module** — if yes, install the whole bundle without
asking item by item; just tell the user what's included:
- add `packs/academic/rules.md` + `packs/academic/prisma.md` to their CLAUDE.md
  (as sections that reference the files, not full copies);
- add `packs/academic/thesis-structure.md` (institution-neutral; **ask the user
  for their institution** and note that the structure should be adapted to their
  institution's directive);
- install the academic MCPs: `semantic-scholar`, `research-hub`, `notebooklm`
  (these come with the module — informed, not asked).

Only deviate from the bundle if the user explicitly asks to change something.

## Step 7 — context management (power profile only)

Per `packs/context-management/` (spec `repo-vault.md`). Ask (AskUserQuestion): **"Do you
have (or will you buy) Obsidian Sync?"**
- **Yes → sync mode:** one Obsidian vault `~/vault` with `projects/<project>/` per project,
  synced to every device. Write `~/.config/claude-vault/config.json`
  `{"mode": "sync", "root": "~/vault", "projects_root": "~/projects"}`, create `~/vault`
  (claude-obsidian "set up wiki"), `git init` it on this machine only, and tell the user to
  open `~/vault` in Obsidian and connect Sync there.
- **No → repo mode:** each project's vault is `<repo>/vault/`, committed with the code.
  Write the same file with `"mode": "repo"`; the global `~/vault` stays for cross-project notes.
Ask which projects hold data that must never be synced (client NDA, employer, personal
finance) and write `<project>/.claude/vault.json` `{"path": "vault", "reason": "…"}` for each.
Then run `vault-doctor --all` and offer `vault-scaffold` for projects without a vault.
Explain graphify. Add the memory rules from `profiles/power.md` § Memory to their CLAUDE.md.

## Step 7b — agent governance (power profile; recommended for anyone running agents)

"Do you run multi-agent work (agents working in parallel)?" → yes: install it as a
bundle (informed, not asked per item). Every agent runs as its own background Claude Code
session in its own worktree, shown in tmux (`agent-tmux`, `agent-board`):
- Claude Code ≥ 2.1.332 (agent view, `claude --bg`) — on macOS the `claude-code@latest` cask; tmux;
- `bash packs/agent-governance/install.sh` (roles → `~/.claude/agents`, agent CLIs →
  `~/.local/bin`, agent hooks + telemetry env → `~/.claude/settings.json`, `agent-meter`
  login service; `AIOS_URL=… bash install.sh` also forwards to aios and creates its token);
- `claude plugin marketplace add <this repo>` + `claude plugin install agent-governor@claude-setup`;
- settings `env`: `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`; Dynamic workflows on in `/config`;
- optional mods from `packs/agent-governance/install.md` (cache-tax, agents-observe, you-should-know);
- add the "Agent governance" + "Karpathy principles" summary from `profiles/power.md` and the
  phase-run Definition of Done to their CLAUDE.md.

## Step 8 — summary

List: what's installed, what remains manual (login, API keys, vault), and where
the docs are. Verify: `claude plugin list`, contents of `~/.claude.json`,
existence of `~/.claude/CLAUDE.md`, that `~/.claude/hooks/` is wired in settings,
and (if caveman installed) that the Step 2b validation passed — `defaultMode`
persisted in `~/.config/caveman/config.json` and the activation hook emits the
`CAVEMAN MODE ACTIVE — level: <chosen>` banner.
