#!/usr/bin/env bun
// agent-spawn <role> <task> --brief <file> [--paths <glob>…] [--points <n>]
// Starts a governance agent as its own background Claude Code session in its own worktree and
// records it in the run state. Exit 0 spawned (prints the session name), 1 refused, 2 usage.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { MAX_ROUNDS, MAX_RUNNING, pathsOverlap, readState, sessionName, WORKTREES_DIR, writeState, type SessionRecord } from './lib/state.ts'

export type ClaudeResult = { code: number; stdout: string; stderr: string }
export type Deps = { agentsDir: string; now: () => string; runClaude: (args: string[], cwd: string) => Promise<ClaudeResult> }

const WRITERS = new Set(['implementer', 'mechanic', 'designer', 'motion-designer', 'fixer', 'simplifier', 'paper-editor'])
const ACTIVE = new Set(['running', 'paused'])
// Deny rules hold even in bypass mode: defense in depth next to the agent-guard hook.
const SESSION_SETTINGS = JSON.stringify({
  remoteControlAtStartup: false,
  permissions: { deny: ['Bash(git push:*)', 'Bash(gh pr create:*)', 'Bash(gh pr merge:*)', 'Bash(claude:*)', 'Bash(agent-spawn:*)'] },
})
const USAGE = 'usage: agent-spawn <role> <task> --brief <file> [--paths <glob>…] [--points <n>]'

function parse(argv: string[]) {
  const [role, task, ...rest] = argv
  let brief = ''
  let points = 1
  const paths: string[] = []
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--brief') brief = rest[++i] ?? ''
    else if (rest[i] === '--points') points = Number(rest[++i])
    else if (rest[i] === '--paths') while (rest[i + 1] && !rest[i + 1].startsWith('--')) paths.push(rest[++i])
    else return null
  }
  if (!role || !task || role.startsWith('--') || !brief || !Number.isFinite(points)) return null
  return { role, task, brief, points, paths }
}

function footer(paths: string[]): string {
  const where = paths.length ? paths.join(', ') : 'none (read-only role: do not edit files)'
  return [
    '',
    '---',
    'Governance (binding):',
    `- Allowed paths: ${where}. Edits elsewhere are blocked.`,
    `- You get at most ${MAX_ROUNDS} re-briefs from the manager; work the whole brief in this round.`,
    '- Commit only to your own worktree branch; never push, never open a PR, never start other agents or sessions.',
    '- When done, write .claude/agent-report.json in your worktree: {"status": "done|partial|blocked", "summary", "files", "tests", "concerns"}.',
    '- If a decision in the brief is open and you cannot settle it from the repo, write the question to .claude/agent-question.md and stop.',
  ].join('\n')
}

export async function spawnAgent(argv: string[], root: string, deps: Deps): Promise<{ code: number; out: string }> {
  const a = parse(argv)
  if (!a) return { code: 2, out: USAGE }
  if (!existsSync(join(deps.agentsDir, `${a.role}.md`))) return { code: 1, out: `unknown role: ${a.role}` }
  if (!existsSync(a.brief)) return { code: 2, out: `brief not found: ${a.brief}` }
  const name = sessionName(a.role, a.task)
  const state = readState(root)
  const live = Object.values(state.sessions).filter((s) => ACTIVE.has(s.status))
  if (state.sessions[name] && ACTIVE.has(state.sessions[name].status)) return { code: 1, out: `duplicate: ${name} is already ${state.sessions[name].status}` }
  if (live.length >= MAX_RUNNING) return { code: 1, out: `refused: ${MAX_RUNNING} agents already running` }
  if (WRITERS.has(a.role)) {
    const clash = live.find((s) => WRITERS.has(s.role) && pathsOverlap(s.allowedPaths, a.paths))
    if (clash) return { code: 1, out: `refused: paths overlap with ${clash.name}` }
  }
  const prompt = `[agent-brief] ${readFileSync(a.brief, 'utf8').trim()}\n${footer(a.paths)}`
  const res = await deps.runClaude(['--bg', '--worktree', name, '--name', name, '--agent', a.role,
    '--permission-mode', 'bypassPermissions', '--settings', SESSION_SETTINGS, prompt], root)
  const shortId = res.stdout.match(/claude attach (\w+)/)?.[1]
  if (res.code !== 0 || !shortId) return { code: 1, out: `spawn failed: ${res.stderr.trim() || res.stdout.trim()}` }
  const listed = await deps.runClaude(['agents', '--json'], root)
  const found = (JSON.parse(listed.stdout || '[]') as { id: string; sessionId?: string }[]).find((s) => s.id === shortId)
  const record: SessionRecord = {
    name, role: a.role, task: a.task, sessionId: found?.sessionId ?? shortId,
    worktree: join(root, WORKTREES_DIR, name), branch: `worktree-${name}`, storyPoints: a.points, round: 0,
    status: 'running', ownerInterventions: 0, allowedPaths: a.paths, startedAt: deps.now(),
  }
  const fresh = readState(root)
  fresh.sessions[name] = record
  writeState(root, fresh)
  return { code: 0, out: name }
}

export async function runClaude(args: string[], cwd: string): Promise<ClaudeResult> {
  const p = Bun.spawn(['claude', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { code: await p.exited, stdout, stderr }
}

if (import.meta.main) {
  const root = (await Bun.$`git rev-parse --show-toplevel`.quiet().nothrow().text()).trim() || process.cwd()
  const res = await spawnAgent(process.argv.slice(2), root, {
    agentsDir: join(homedir(), '.claude', 'agents'), now: () => new Date().toISOString(), runClaude,
  })
  console[res.code === 0 ? 'log' : 'error'](res.out)
  process.exit(res.code)
}
