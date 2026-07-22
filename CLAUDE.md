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
- `profiles/power.md` — Obsidian-for-Claude (global + repo vaults), graphify,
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

## Step 3 — MCP servers

Catalog with descriptions and keys: `mcps/README.md`. Offer a multiselect
(all/none/individually) for standalone MCPs. **Module MCPs come with their
module** — don't ask per item:
- Obsidian/Power module → `obsidian-vault`.
- Academic module → `semantic-scholar`, `research-hub`, `notebooklm`.
Inform the user these are included; only change on request.

Merge the chosen servers from `mcps/mcp-servers.json` into `~/.claude.json`
(jq, preserve existing content). **Replace `~` paths in args (obsidian-vault,
research-hub) with the user's absolute path** — MCP servers don't expand the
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
- `vault-commit-reminder.sh` → PostToolUse (matcher `Bash`)
- `pre-compact-snapshot.sh` → PreCompact
- `session-load.sh` → SessionStart
- `session-persist.sh` → SessionEnd

These enforce: no secrets pushed, commit=vault-update reminder, pre-compact state
preservation, and session memory load/save. Explain what each does.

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

Per `packs/context-management/`: offer to create the global vault (`~/vault`,
claude-obsidian plugin → "set up wiki"), explain repo vaults and graphify. If the
user wants it, add the memory rules from `profiles/power.md` § Memory to their CLAUDE.md.

## Step 8 — summary

List: what's installed, what remains manual (login, API keys, vault), and where
the docs are. Verify: `claude plugin list`, contents of `~/.claude.json`,
existence of `~/.claude/CLAUDE.md`, and that `~/.claude/hooks/` is wired in settings.
