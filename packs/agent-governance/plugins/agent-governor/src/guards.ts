export const COMMIT_DENY = 'Agents never commit, push or rewrite history. Leave changes uncommitted; the orchestrator commits once per run after Matej accepts.'
export const ESCAPE_DENY = 'Agents may not publish to remotes, start nested Claude sessions or drive agent sessions (agent-spawn/send/merge).'
export const RUNS_DENY = 'The run header area (.superpowers/runs/) belongs to the orchestrator and Matej.'
export const RALPH_DENY = 'ralph-loop runs only when Matej types /ralph-loop himself, with --max-iterations.'
export const STOP_DENY = 'STOP by supervisor: call no more tools. Reply now with your report (status, summary, files, tests, concerns) including what remains.'

// Subagents fail closed: any mention of git together with a history-writing subcommand is denied,
// whatever the syntax (quoting, sh -c, $(...), xargs, global options, absolute paths).
const GIT = /(^|[^\w-])git([^\w-]|$)/
const WRITES = /(^|[^\w-])(commit|push|merge|cherry-pick|revert|am|rebase|stash|commit-tree|update-ref|subtree|notes|tag|reset)([^\w-]|$)/

export function isCommitCommand(cmd: string): boolean {
  return GIT.test(cmd) && WRITES.test(cmd)
}

function segments(cmd: string): string[] {
  return cmd.split(/[;&|\n`(]|\$\(/).map((s) => s.trim().replace(/^(\w+=\S*\s+)+/, '')).filter(Boolean)
}

export function isEscapeCommand(cmd: string): boolean {
  if (/(^|[^\w-])gh\s+(pr\s+(create|merge)|api|repo\s+sync|release\s+create)\b/.test(cmd)) return true
  // only in command position: reading the CLIs' sources (`cat bin/agent-spawn.ts`) stays allowed
  return segments(cmd).some((s) => /^(bunx?\s+(run\s+)?)?(\S*\/)?(claude|agent-(spawn|send|merge)(\.ts)?)(\s|$)/.test(s))
}

export function isGuardedMcpTool(tool: string): boolean {
  return /^mcp__.*git.*__.*(push|create|update|merge|delete|fork|branch|commit|write)/i.test(tool)
}

// Subagents never need the governance area: deny any mention of it, after collapsing `//` and `/./`
// and resolving `..` (security-guidance commit review). Bash is not a sandbox; this is a guard, not a jail.
function normalize(text: string): string {
  let t = text.replace(/\/+/g, '/').replace(/\/(\.\/)+/g, '/')
  let prev = ''
  while (prev !== t) { prev = t; t = t.replace(/[^/\s]+\/\.\.\//g, '') }
  return t
}

export function touchesRuns(text: string): boolean {
  return /\.superpowers|current-phase/.test(normalize(text))
}

export function isRalphSkill(skill: string): boolean {
  return /(^|:)ralph-loop$/.test(skill)
}

export function isRalphStart(command: string): boolean {
  return command === 'ralph-loop' || command === 'ralph-loop:ralph-loop'
}

export function ralphArgsProblem(args: string): string | null {
  return /--max-iterations\s+\d+/.test(args) ? null : 'Add --max-iterations <n> and scope the loop to one task.'
}

export function normalizeCommand(cmd: string): string {
  return cmd.replace(/\s+/g, ' ').trim()
}

export function toRepoPath(path: string, cwd: string): string {
  const root = cwd.endsWith('/') ? cwd : `${cwd}/`
  return path.startsWith(root) ? path.slice(root.length) : path
}
