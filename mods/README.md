# Mods

A mod is a Claude Code plugin with a hooks module: TypeScript functions that run inside Claude Code on its
events (tool calls, commands, rendering) and can draw panes and bands. Mods need Claude Code ≥ 2.1.332.

This folder holds the mods built in claude-setup, plus a catalog of every mod the setup uses
(`mods.json` is the machine-readable copy).

## Install from this marketplace

```bash
claude plugin marketplace add ~/projects/claude-setup
claude plugin install filetree@claude-setup
```

In a session, `/plugin` lists active mods. Built-in mods are enabled with `/plugin enable <name>@builtin`.

## Catalog

| Mod | Purpose | Source | Pin | Default | Risk notes |
|---|---|---|---|---|---|
| filetree | `/files` pane: project tree coloured by what Claude read, edited, created or committed; Enter shows the diff | `./mods/filetree` | this repo, 0.1.0 | no | read-only git commands, hardened (`--literal-pathspecs --no-optional-locks -c core.fsmonitor=false`; diffs `--no-ext-diff --no-textconv`), at most every 3 s while the pane is open; reads a file when you open it; writes nothing. Limits: colours tuned for dark terminals |
| agent-governor | Sessions pane (agent-board), overview pane, agent guards | `./packs/agent-governance/plugins/agent-governor` | this repo, 0.2.0 | yes (agent-governance bundle) | denies the Agent tool for roster roles (they run as sessions); polls `agent-board --json` every 3 s while a session pane is shown; runs commands through `$.process.run` |
| cache-tax | Cold-send guard for the prompt cache | `karanb192/claude-code-mods` marketplace | not pinned | no | third-party, unpinned; `/keepwarm 90m` before a break only, never `/keepwarm always` |
| cc-plugin-you-should-know | Heads-up side agent | built into Claude Code | ships with Claude Code | no | costs tokens; check `/usage` after a week |
| cc-plugin-easel | Registers its own tools (`$.tool.register`) | built into Claude Code | ships with Claude Code | no | adds tools to every session |
| cc-intelligent-ui | Answers drawn as rendered Markdown pictures, live Typst | `razorback16/cc-intelligent-ui`, local clone `~/.local/share/claude-mods/cc-intelligent-ui` | `0731fc0b3d563e4ac28f7cba5d4421068f40b73b` | no | third-party; clipboard and terminal images; install only from the pinned clone, **never** `site/install.sh` |

"Default" means a claude-setup bundle installs or enables the mod without asking.

## Build a mod here

Put it in `mods/<name>/` (`.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.ts`, `src/`,
`tests/`), add it to `.claude-plugin/marketplace.json`, `mods.json` and the table above. Test with
`claude plugin test mods/<name>` and `claude plugin validate mods/<name>`; agent sessions run `bun test` with
the shim in `tests/bun-preload.ts`, which skips host tests.
