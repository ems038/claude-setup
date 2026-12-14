# Agent orchestration standard — research and proposal (draft)

> **Superseded (2026-12-14):** turn caps (`maxTurns`) were dropped — bounds are rounds + story points only — and
> the `workflows/phase-run.js` subagent engine was replaced by agent sessions and the `phase-run` skill
> (`docs/superpowers/specs/2026-12-13-agent-sessions-design.md`). Kept as a historical record.

Date: 2026-12-05. Status: **draft, nothing here is applied yet**. Asked for by Matej:
minimal rounds per agent, brief-in / report-out instead of context transfer, agents in
their own windows, a manager that stays in one pane, loose story-point guard, limits on
agent count and pane count.

Local setup checked the same day: terminal is Ghostty, tmux is installed, cmux and iTerm2
are not, machine has 24 GB RAM. `claude-team` alias exists (agent teams, tmux mode).

## 1. What the sources say

Primary sources were read directly; blog-level sources are marked as such.

### Anthropic (primary)

- **Brief in.** "Each subagent needs an objective, an output format, guidance on the tools
  and sources to use, and clear task boundaries." Without it agents "duplicate work, leave
  gaps, or fail to find necessary information." [A1]
- **Report out.** A subagent returns "only a condensed, distilled summary of its work
  (often 1,000-2,000 tokens)" [A2]. Larger output goes to files: subagents "store their
  work in external systems, then pass lightweight references back to the coordinator" [A1].
- **Cost.** Agents use about 4× the tokens of chat, multi-agent systems about 15× [A1].
  Agent teams use "approximately 7x more tokens than standard sessions when teammates run
  in plan mode" [A4].
- **Effort scaling.** 1 agent with 3–10 tool calls for a simple lookup; 2–4 subagents with
  10–15 calls each for a comparison; more than 10 only for complex research with clearly
  divided work. The rule exists because early agents spawned "50 subagents for simple
  queries" [A1].
- **Coding is a weak fit for parallel agents.** Poor fit when agents must "share the same
  context" or have "many dependencies"; "most coding tasks involve fewer truly
  parallelizable tasks than research" [A1].
- **Subagents in Claude Code** [A3]: fresh context, no parent history; only the final
  report returns; the full transcript stays on disk at
  `~/.claude/projects/<project>/<session>/subagents/agent-<id>.jsonl`; a finished agent can
  be continued with `SendMessage` with its context intact. Default concurrency is at least
  20 (`CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`), nesting up to three layers
  (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` turns nesting off). `maxTurns` is "maximum
  number of agentic turns"; at the limit the output comes back marked partial and the
  agent can be resumed. There is no per-agent token budget field.
- **Agent teams** [A4] (experimental): "Start with 3-5 teammates", "5-6 tasks per
  teammate", no hard cap. Teammates are full sessions: the lead's history "does not carry
  over", they load CLAUDE.md, MCP servers and skills, and get the spawn prompt. Split panes
  need tmux or iTerm2. One team per session, no nested teams, `/resume` does not restore
  in-process teammates. Hooks: `TeammateIdle`, `TaskCreated`, `TaskCompleted`. "For
  sequential tasks, same-file edits, or work with many dependencies, a single session or
  subagents are more effective."

### Cognition (primary, the counter-position)

- 2025: "Share context, and share full agent traces" and "Actions carry implicit
  decisions, and conflicting decisions carry bad results." Parallel writers without shared
  context produce work built on conflicting assumptions [C1].
- 2026 follow-up: still true "for parallel-writer swarms". What works is setups "where
  writes stay single-threaded": read-only subagents, a reviewer that shares no context with
  the coder, a manager that coordinates children ("map-reduce-and-manage"). Unstructured
  swarms are "mostly a distraction". "The open problems are all communication problems."
  [C2]

### Terminal layer

- **cmux** (primary: README and docs) [T1]: macOS terminal built on Ghostty's renderer,
  reads the existing Ghostty config. `cmux claude-teams` starts Claude Code with agent
  teams; teammates "appear as native cmux splits instead of tmux panes", stacked in an
  agent column beside the leader, with notifications and sidebar metadata. No tmux needed.
  CLI and socket API (`new-split`, `send`, `notify`). Not stated: any pane limit,
  auto-close of finished panes. App is GPL-3.0-or-later.
- **How many agents one person can supervise** (blogs only, they cite each other): 3–5,
  some say 2–4. The stated bottleneck is reviewing the output, not starting the agents.
  No controlled study found.

## 2. What this means for the ideas

| Idea | Verdict | Why |
|---|---|---|
| Manager reads a brief, never the agent's context | Keep, already the rule | Matches [A1][A2]; packet ≤ 3k tokens is in line with the 1–2k summary figure |
| Agent works alone, asks as little as possible | Keep, with one condition | Works only if the brief fixes the decisions up front [C1]. An agent that guesses silently is the Cognition failure case |
| "3 turns" per agent | Keep as **3 rounds**, not 3 `maxTurns` | See section 3 |
| Agents in their own windows | Possible two ways | Section 5 |
| Story points as a loose loop guard, hidden from the agent | Keep | Agents already do not see their points; make the trigger softer (section 4) |
| Many agents at once | Cap low | 3–5 from the docs and practice; writers stay single-threaded per file set [C2] |

## 3. Rounds versus turns

Claude Code's `maxTurns` counts agentic turns inside one run (roughly one model step with
its tool calls). Reading a file, editing it and running the tests is already three. A cap
of 3 there would stop every agent before it finishes anything.

What the idea needs is a cap on **rounds**: how many times an agent hands back to the
manager.

- Round 1: the agent gets the brief, does the whole job, returns the report.
- Rounds 2 and 3: only if the manager or a reviewer sends something back (a finding, a
  disagreement). Done with `SendMessage` to the same agent, so its context is reused and
  nothing is re-sent.
- After round 3 the agent is closed and the manager decides: accept, new agent with a
  better brief, or ask Matej.

The agent is told this in its brief: "You have 3 rounds. Finish in the first. Ask only
when the brief leaves a decision open that you cannot settle from the repo."

`maxTurns` stays in the role definition as the hidden hard stop. It is the only limit
Claude Code enforces by itself. The current values (15–80) are uncalibrated.

This is close to what `/phase-run` does today (implement → review → `fix_rounds_max: 2`).
The change is that the limit becomes one rule for every agent and the agent knows it.

## 4. Story points

- Scale as Matej wrote it: 1, 3, 4, 7, 11, 18, 29 (Lucas numbers; same ~1.6 step as
  Fibonacci, so nothing else changes). Today the code uses 0, 1, 2, 3, 5, 8, 13, 21, 34.
- Table, at the current uncalibrated rate of 250k tokens per point (cache reads included):

  | SP | Tokens | Typical task |
  |---|---|---|
  | 1 | 250k | lookup, rename, one-file fix |
  | 3 | 750k | small component with tests |
  | 4 | 1.0M | component plus wiring |
  | 7 | 1.75M | feature across a few files |
  | 11 | 2.75M | module slice |
  | 18 | 4.5M | large task, consider splitting |
  | 29 | 7.25M | split it |

- Agents never see points or tokens (already true: no agent definition mentions them).
- Softer trigger than today. Today the agent is paused the moment the task reaches 100%.
  Proposed: at 100% nothing happens except a mark in the pane; at the next step of the
  scale (about 160%) the manager reads the packet and decides; Matej is asked only if the
  manager sees a loop or a scope problem. Loop (same command 4×) and stall (8 turns
  without a write) triggers stay as they are; they are the real loop guard.

## 5. Windows

What Matej wants: one manager pane with the mods, small panes that appear per working
agent.

| Option | Panes | Cost | Works with the governor mod |
|---|---|---|---|
| A. Subagents (today's `/phase-run`) | none; agents are rows in the Agents pane, transcript opens from there | lowest; subagents get a short system prompt | yes |
| B. Agent teams in tmux | one tmux pane per teammate | every teammate is a full session and loads the whole CLAUDE.md, MCP and skill set; about 7× in plan mode [A4] | **unknown**, needs a spike |
| C. Agent teams in cmux (`cmux claude-teams`) | native splits in an agent column beside the manager, notification ring when an agent needs attention | same as B | **unknown**, needs a spike |

Notes:

- Ghostty alone cannot show teammate panes; tmux inside Ghostty can (option B), cmux
  replaces both (option C).
- The session start context here is very large (plugins, skills, MCP lists). Under B or C
  every teammate pays that on start. Subagents do not.
- B and C are experimental upstream; the governor was built on subagent hooks.

Recommendation: keep A as the engine for sequential phase work. Spike C on one review
panel (3 reviewers, read-only), because that is the case agent teams are meant for and
the case where watching panes helps. Decide after measuring tokens with
`usage_report.py`.

## 6. Limits on count and panes

- **Running agents:** at most 4 at once. One writer per set of files (`allowed_paths`
  never overlap); the rest are readers (reviewers, explorers). Enforce with
  `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS=4`.
- **Nesting:** off (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1`). Only the orchestrator
  spawns.
- **Heavy commands:** builds and full test runs never in parallel (24 GB RAM; existing
  rule).
- **Visible panes:** a pane is readable down to about 80 columns × 20 rows. Rule:
  manager keeps at least half the width; worker panes = min(running agents, 4), stacked
  in one column, or 2 × 2 on a wide screen. If the terminal cannot give every pane
  80 × 20, the extra agents run without a pane and stay visible only as rows in the
  Agents pane. Nothing is ever split smaller than that.
- **More work than 4 agents:** it queues. The plan already caps a phase at a handful of
  tasks; more parallelism is not worth the review load [A1][C2].

## 7. Product side (aios), recorded here so it is not lost

Same protocol, applied to the product agents: the user talks to a manager agent; each
other agent has a name taken from what the user set it up to do and keeps its own agenda;
the manager decides the work unless the user opens that agent's tab and talks to it
directly; agents hand back short reports, the manager never loads their full context.
Belongs to the planned sub-project "agents & notifications"; needs its own spec.

## 8. Open decisions for Matej

Decided 2026-12-06: point 1 is yes. Matej meant rounds (leaving the session to ask or
report to another agent before finishing); turns do not matter as long as the spend stays
inside the story points. Applied the same day: `rules.md` §Rounds, the brief line in
`workflows/phase-run.js`, and the points trigger moved to 1.6× (`POINTS_SLACK` in
`watchdog.ts`). Points 2 and 3 (scale) are still open.

1. "3 turns" means 3 rounds (hand-backs), with `maxTurns` kept as a hidden hard stop?
2. Window layer: stay on subagents and spike cmux teams for review panels, or move
   everything to teams now?
3. Story-point trigger: soften as in section 4, and switch the scale to 1, 3, 4, 7, 11,
   18, 29?

## Sources

- [A1] Anthropic, How we built our multi-agent research system — https://www.anthropic.com/engineering/multi-agent-research-system
- [A2] Anthropic, Effective context engineering for AI agents — https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- [A3] Claude Code docs, Subagents — https://code.claude.com/docs/en/sub-agents
- [A4] Claude Code docs, Agent teams — https://code.claude.com/docs/en/agent-teams ; Costs — https://code.claude.com/docs/en/costs
- [C1] Cognition, Don't Build Multi-Agents — https://cognition.com/blog/dont-build-multi-agents
- [C2] Cognition, Multi-Agents: What's Actually Working — https://cognition.com/blog/multi-agents-working
- [T1] cmux — https://github.com/manaflow-ai/cmux ; https://cmux.com/docs/agent-integrations/claude-code-teams
- Blog-level, not verified: supervision span 3–5 agents (mindstudio.ai, dev.to, developertoolkit.ai)
