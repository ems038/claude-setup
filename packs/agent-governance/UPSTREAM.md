# Upstream sources of agent prompts

Curated copies: bodies taken from the sources below, lines with auto-delegation phrases
("PROACTIVELY", "MUST BE USED", "Use this agent", "autonomously and proactively") and
"When to invoke" sections removed, unbounded "iterate until …" bounded by the turn
budget, then our role rules and output contract appended. Frontmatter is ours.

| Agent | Source | License |
|---|---|---|
| planner | affaan-m/everything-claude-code `agents/planner.md` @ ef648e0 | MIT |
| explorer | anthropics claude-plugins-official `feature-dev/agents/code-explorer.md` | Apache-2.0 |
| mechanic | own | — |
| implementer | own; based on obra/superpowers `subagent-driven-development/implementer-prompt.md` + ECC `tdd-guide.md` | MIT |
| spec-reviewer | own; based on superpowers `task-reviewer-prompt.md` | MIT |
| fixer | ECC `agents/build-error-resolver.md` @ ef648e0 | MIT |
| simplifier | claude-plugins-official `code-simplifier/agents/code-simplifier.md` | Apache-2.0 |
| code-reviewer | claude-plugins-official `pr-review-toolkit/agents/code-reviewer.md` + "Review Priorities" of ECC `typescript-reviewer.md`, `python-reviewer.md` @ ef648e0 | Apache-2.0 / MIT |
| security-reviewer | ECC `agents/security-reviewer.md` @ ef648e0 | MIT |
| test-analyst | claude-plugins-official `pr-review-toolkit/agents/pr-test-analyzer.md` | Apache-2.0 |
| failure-hunter | claude-plugins-official `pr-review-toolkit/agents/silent-failure-hunter.md` | Apache-2.0 |
| Karpathy principles | forrestchang/andrej-karpathy-skills `CLAUDE.md` | MIT |
| Remotion skills | remotion-dev/skills | Remotion license: free for individuals, for-profit organizations with up to 3 employees, non-profits and evaluation; otherwise a Company License |
| HyperFrames skills | heygen-com/hyperframes | Apache-2.0 |
| designer, motion-designer, design-reviewer | own; skills impeccable, ui-ux-pro-max, design-motion-principles, humanizer, Remotion, HyperFrames | see each skill |
| cache-tax mod | karanb192/cache-tax | MIT |
| you-should-know mod | built into Claude Code | Anthropic |
| agents-observe | simple10/agents-observe | see repo |
| Agents/Files pane design | reference screenshots (RoboNuggets video), own implementation | — |
