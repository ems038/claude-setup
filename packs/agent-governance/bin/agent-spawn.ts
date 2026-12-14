#!/usr/bin/env bun
// agent-spawn <role> <task> --brief <file> [--paths <glob>…] [--points <n>]
// Starts a governance agent as its own background Claude Code session in its own worktree and
// records it in the run state. Exit 0 spawned (prints the session name), 1 refused, 2 usage.
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { finish, projectRoot } from './lib/cli.ts'
import { ACTIVE, MAX_ROUNDS, MAX_RUNNING, OPEN, pathsOverlap, readState, sessionName, updateSession, WORKTREES_DIR, writeState } from './lib/state.ts'

export type ClaudeResult = { code: number; stdout: string; stderr: string }
export type RunClaude = (args: string[], cwd: string) => Promise<ClaudeResult>
export type Deps = { agentsDir: string; now: () => string; runClaude: RunClaude; sleep?: (ms: number) => Promise<void> }
type Listed = { id?: string; sessionId?: string; pid?: number | null; state?: string | null }

const WRITERS = new Set(['implementer', 'mechanic', 'designer', 'motion-designer', 'fixer', 'simplifier', 'paper-editor'])
// Deny rules hold even in bypass mode: defense in depth next to the agent-guard hook. The sandbox
// confines every Bash command (and its children) at OS level. The repo's git store is never
// writable (refs, objects and worktree metadata could steer git that runs outside the sandbox),
// so agents do not commit: the manager commits their worktree with hardened git at merge time.
// Caches are private per session so nothing an agent writes is executed later by the owner.
const DENY = ['Bash(git push:*)', 'Bash(gh pr create:*)', 'Bash(gh pr merge:*)', 'Bash(claude:*)', 'Bash(agent-spawn:*)']
const WEB_ROLES = new Set(['citation-reviewer'])
const CREDENTIALS = ['~/.ssh', '~/.aws', '~/.config/gh', '~/.claude/agent-meter', '~/.netrc', '~/.git-credentials', '~/.docker', '~/.config/claude-vault']
const GIT_HOSTS = ['github.com', '*.github.com', 'ssh.github.com', 'gitlab.com', '*.gitlab.com', 'bitbucket.org', '*.bitbucket.org']
const REGISTRIES = ['registry.npmjs.org', 'pypi.org', 'files.pythonhosted.org']

function remoteHosts(root: string): string[] {
  const out = Bun.spawnSync(['git', '-C', root, 'remote', '-v']).stdout.toString()
  const hosts = [...out.matchAll(/(?:@|:\/\/)(?:[^@/\s]+@)?([A-Za-z0-9.-]+)[:/]/g)].map((m) => m[1])
  return [...new Set(hosts)]
}

export function sessionSettings(root: string, name: string, role: string): string {
  const cache = `/tmp/claude/agent-cache/${name}`
  return JSON.stringify({
    remoteControlAtStartup: false,
    // `fresh` (the default) would branch from origin/<default>; agents must start from the run branch
    worktree: { baseRef: 'head' },
    env: { XDG_CACHE_HOME: cache, BUN_INSTALL_CACHE_DIR: `${cache}/bun`, UV_CACHE_DIR: `${cache}/uv`, npm_config_cache: `${cache}/npm` },
    permissions: {
      deny: [...DENY, ...(WEB_ROLES.has(role) ? [] : ['WebFetch', 'WebSearch']), ...CREDENTIALS.map((c) => `Read(${c}/**)`)],
    },
    sandbox: {
      enabled: true, allowUnsandboxedCommands: false, failIfUnavailable: true,
      filesystem: {
        denyWrite: [join(root, '.git'), join(root, WORKTREES_DIR, name, '.git'), join(root, '.superpowers')],
        denyRead: CREDENTIALS,
      },
      network: { allowLocalBinding: true, allowedDomains: REGISTRIES, deniedDomains: [...new Set([...GIT_HOSTS, ...remoteHosts(root)])] },
    },
  })
}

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
  if (!role || !task || !/^[a-z0-9-]+$/.test(role) || !brief || !Number.isFinite(points) || points <= 0) return null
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
    '- Do not commit (the repo git store is read-only for you); leave your changes in the worktree, the manager commits them. Never push, never open a PR, never start other agents or sessions.',
    '- When done, write .claude/agent-report.json in your worktree: {"status": "done|partial|blocked", "summary", "files", "tests", "concerns"}.',
    '- If a decision in the brief is open and you cannot settle it from the repo, write the question to .claude/agent-question.md and stop.',
  ].join('\n')
}

const LOCK = '.superpowers/runs/spawn.lock'
const LOCK_STALE_MS = 60_000

/** Exclusive lock around check → spawn → record, so two managers cannot both pass the limits. */
async function withLock<T>(root: string, sleep: (ms: number) => Promise<void>, fn: () => Promise<T>): Promise<T | null> {
  const file = join(root, LOCK)
  mkdirSync(join(root, '.superpowers/runs'), { recursive: true })
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      closeSync(openSync(file, 'wx'))
      try { return await fn() } finally { rmSync(file, { force: true }) }
    } catch (err: any) {
      if (err?.code !== 'EEXIST') throw err
      if (Date.now() - statSync(file).mtimeMs > LOCK_STALE_MS) rmSync(file, { force: true })
      else await sleep(200)
    }
  }
  return null
}

function excludeAgentFiles(root: string): void {
  const p = Bun.spawnSync(['git', '-C', root, 'rev-parse', '--git-common-dir'])
  if (p.exitCode !== 0) return
  const common = p.stdout.toString().trim()
  const dir = join(isAbsolute(common) ? common : join(root, common), 'info')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'exclude')
  const have = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const missing = ['.claude/agent-report.json', '.claude/agent-question.md'].filter((l) => !have.split('\n').includes(l))
  if (missing.length) appendFileSync(file, (have && !have.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n')
}

async function listed(deps: Deps, root: string): Promise<Listed[] | null> {
  const res = await deps.runClaude(['agents', '--json', '--all'], root)
  if (res.code !== 0) return null
  try { return JSON.parse(res.stdout || '[]') as Listed[] } catch { return null }
}

export async function spawnAgent(argv: string[], root: string, deps: Deps): Promise<{ code: number; out: string }> {
  const a = parse(argv)
  if (!a) return { code: 2, out: USAGE }
  if (!existsSync(join(deps.agentsDir, `${a.role}.md`))) return { code: 1, out: `unknown role: ${a.role}` }
  if (!existsSync(a.brief)) return { code: 2, out: `brief not found: ${a.brief}` }
  const sleep = deps.sleep ?? Bun.sleep
  const res = await withLock(root, sleep, () => spawnLocked(a, root, deps, sleep))
  return res ?? { code: 1, out: 'refused: another spawn is in progress (lock held); retry in a moment' }
}

async function spawnLocked(a: NonNullable<ReturnType<typeof parse>>, root: string, deps: Deps, sleep: (ms: number) => Promise<void>) {
  const name = sessionName(a.role, a.task)
  const spaced = a.paths.find((p) => /\s/.test(p))
  if (spaced) return { code: 1, out: `refused: allowed path "${spaced.slice(0, 80)}" contains whitespace — pass each path as its own argument (zsh does not split $VAR)` }
  // Allowed paths are relative to the root: the guard and agent-merge compare them with repo paths.
  const dotdot = a.paths.find((p) => p.split('/').includes('..'))
  if (dotdot) return { code: 1, out: `refused: allowed path "${dotdot.slice(0, 80)}" has a .. segment — give a path inside the project root` }
  const prefix = root.endsWith('/') ? root : `${root}/`
  const outside = a.paths.find((p) => isAbsolute(p) && p !== root && !p.startsWith(prefix))
  if (outside) return { code: 1, out: `refused: allowed path "${outside.slice(0, 80)}" is outside the project root ${root} — allowed paths are relative to the root` }
  a.paths = a.paths.map((p) => (isAbsolute(p) ? p.slice(prefix.length) || '.' : p))
  const covers = a.paths.find((p) => pathsOverlap([p], ['.claude/']))
  if (covers) return { code: 1, out: `refused: allowed path ${covers} covers .claude/ (settings there reload live and their hooks run unsandboxed)` }
  const state = readState(root)
  const rows = await listed(deps, root)
  if (rows) { // sessions that no longer exist free their slot
    let changed = false
    for (const rec of Object.values(state.sessions)) {
      if (ACTIVE.has(rec.status) && rec.sessionId && !rows.some((r) => r.sessionId === rec.sessionId || r.id === rec.sessionId.slice(0, 8))) {
        rec.status = 'lost'
        changed = true
      }
    }
    if (changed) writeState(root, state)
  }
  if (state.sessions[name] && OPEN.has(state.sessions[name].status)) return { code: 1, out: `duplicate: ${name} is ${state.sessions[name].status} and not merged` }
  if (existsSync(join(root, WORKTREES_DIR, name))) return { code: 1, out: `refused: worktree exists for ${name}; merge or remove it first` }
  const live = Object.values(state.sessions).filter((s) => ACTIVE.has(s.status))
  // A slot is held only by a session that really runs (listed, a process, not done): finished gate
  // reviewers waiting for removal do not count. Without a listing every active record counts.
  const running = rows
    ? live.filter((s) => rows.some((r) => (r.sessionId === s.sessionId || r.id === s.sessionId?.slice(0, 8)) && r.pid != null && r.state !== 'done'))
    : live
  if (running.length >= MAX_RUNNING) return { code: 1, out: `refused: ${MAX_RUNNING} agents already running` }
  if (WRITERS.has(a.role)) {
    const clash = live.find((s) => WRITERS.has(s.role) && pathsOverlap(s.allowedPaths, a.paths))
    if (clash) return { code: 1, out: `refused: paths overlap with ${clash.name}` }
  }
  excludeAgentFiles(root)
  const prompt = `[agent-brief] ${readFileSync(a.brief, 'utf8').trim()}\n${footer(a.paths)}`
  const res = await deps.runClaude(['--bg', '--worktree', name, '--name', name, '--agent', a.role,
    '--permission-mode', 'bypassPermissions', '--strict-mcp-config', '--settings', sessionSettings(root, name, a.role), prompt], root)
  const shortId = res.stdout.match(/claude attach (\w+)/)?.[1]
  if (res.code !== 0 || !shortId) return { code: 1, out: `spawn failed: ${res.stderr.trim() || res.stdout.trim()}` }
  let found: Listed | undefined
  for (let attempt = 0; attempt < 5 && !found; attempt++) {
    if (attempt) await sleep(1000)
    found = (await listed(deps, root))?.find((r) => r.id === shortId || r.sessionId?.startsWith(shortId))
  }
  if (!found?.sessionId) return { code: 1, out: `spawned ${shortId} but it is not listed by claude agents; stop it with: claude stop ${shortId}` }
  updateSession(root, name, {
    name, role: a.role, task: a.task, sessionId: found.sessionId,
    worktree: join(root, WORKTREES_DIR, name), branch: `worktree-${name}`, storyPoints: a.points, round: 0,
    status: 'running', ownerInterventions: 0, allowedPaths: a.paths, startedAt: deps.now(),
  })
  return { code: 0, out: name }
}

export async function runClaude(args: string[], cwd: string): Promise<ClaudeResult> {
  const p = Bun.spawn(['claude', ...args], { cwd, stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { code: await p.exited, stdout, stderr }
}

if (import.meta.main) {
  finish(await spawnAgent(process.argv.slice(2), await projectRoot(), {
    agentsDir: join(homedir(), '.claude', 'agents'), now: () => new Date().toISOString(), runClaude,
  }))
}
