// Hooks that run inside agent background sessions (see agent-hook.sh). The agent is found from
// the hook's cwd (<root>/.claude/worktrees/<name>) and its record in <root>/.superpowers/runs.
//   guard        PreToolUse: no push/PR/spawn, writes only inside the agent's allowed paths
//   intervention UserPromptSubmit: untagged prompts are the owner's; counted, never a round
//   attention    Notification: logged; inside tmux opens an attach pane (max 3)
import { appendFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { readState, rootOf, writeState, type SessionRecord } from '../bin/lib/state.ts'

const OWN_FILES = new Set(['.claude/agent-report.json', '.claude/agent-question.md'])
const MAX_PANES = 3

type Ctx = { root: string; name: string; rec: SessionRecord }

function context(cwd: string): Ctx | null {
  const at = rootOf(cwd)
  if (!at) return null
  const rec = readState(at.root).sessions[at.name]
  return rec ? { root: at.root, name: at.name, rec } : null
}

function realish(path: string): string {
  // realpath of the deepest existing ancestor + the rest, so symlinked folders cannot escape
  let head = path
  const tail: string[] = []
  while (!existsSync(head) && dirname(head) !== head) {
    tail.unshift(basename(head))
    head = dirname(head)
  }
  return join(realpathSync(head), ...tail)
}

const under = (path: string, dir: string) => path === dir || path.startsWith(dir + '/')
const scratchDirs = () => [realpathSync(tmpdir()), '/private/tmp', '/tmp']

function writable(path: string, cwd: string, rec: SessionRecord, root: string): boolean {
  const real = realish(isAbsolute(path) ? path : resolve(cwd, path))
  const wt = realish(rec.worktree)
  if (!under(real, wt)) return !under(real, realish(root)) && scratchDirs().some((d) => under(real, d))
  const rel = relative(wt, real)
  if (OWN_FILES.has(rel)) return true
  return rec.allowedPaths.some((p) => {
    const prefix = p.replace(/^\.\//, '').split('*')[0]
    return prefix !== '' && (rel === prefix.replace(/\/$/, '') || rel.startsWith(prefix.endsWith('/') ? prefix : prefix + '/') || rel === prefix)
  })
}

function segments(command: string): string[][] {
  return command.split(/&&|\|\||[;|\n]/).map((s) => s.trim().split(/\s+/).filter(Boolean).map((t) => t.replace(/^['"]|['"]$/g, ''))).filter((s) => s.length)
}

// Scanned over the raw string too, so `bash -c "…"` and `$(…)` cannot hide them. Policy guard for
// well-meaning agents, not a sandbox: real isolation (container/sandbox-exec) is out of scope.
const NESTED: [RegExp, string][] = [
  [/\bgit\s+(?:-[cC]\s+\S+\s+)*push\b/, 'agents never push; the manager integrates your branch'],
  [/\bgh\s+pr\s+(?:create|merge)\b/, 'agents never open or merge PRs'],
  [/(?:^|[\s;&|("'`$])(?:agent-spawn|claude)(?=\s|$|["'`)])/, 'agents never start other agents or Claude sessions'],
]

function forbidden(command: string): string | null {
  for (const [re, why] of NESTED) if (re.test(command)) return why
  for (const t of segments(command)) {
    let i = 0
    if (t[0] === 'git') {
      i = 1
      while (t[i] === '-C' || t[i] === '-c') i += 2
      if (t[i] === 'push') return 'agents never push; the manager integrates your branch'
    }
    if (t[0] === 'gh' && t[1] === 'pr' && ['create', 'merge'].includes(t[2])) return 'agents never open or merge PRs'
    if (t[0] === 'agent-spawn' || t[0] === 'claude' || t[0].endsWith('/claude')) return 'agents never start other agents or Claude sessions'
  }
  return null
}

function shellTargets(command: string): string[] {
  const out: string[] = []
  for (const m of command.matchAll(/(?:^|[^<&\d])\d?>>?\s*([^\s;&|]+)/g)) if (!m[1].startsWith('&') && m[1] !== '/dev/null') out.push(m[1])
  for (const t of segments(command)) {
    if (t[0] === 'tee') out.push(...t.slice(1).filter((a) => !a.startsWith('-')))
    if (t[0] === 'sed' && t.some((a) => a === '-i' || a.startsWith('-i'))) out.push(t[t.length - 1])
  }
  return out.map((p) => p.replace(/^['"]|['"]$/g, ''))
}

function guard(e: any): number {
  const ctx = context(e.cwd ?? '')
  if (!ctx) return 0
  const deny = (why: string) => { console.error(`agent-guard (${ctx.name}): ${why}`); return 2 }
  const input = e.tool_input ?? {}
  if (e.tool_name === 'Bash') {
    const cmd = String(input.command ?? '')
    const why = forbidden(cmd)
    if (why) return deny(why)
    const bad = shellTargets(cmd).find((p) => !writable(p, e.cwd, ctx.rec, ctx.root))
    return bad ? deny(`write outside your allowed paths: ${bad} (allowed: ${ctx.rec.allowedPaths.join(', ') || 'none'})`) : 0
  }
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(e.tool_name)) {
    const p = String(input.file_path ?? input.notebook_path ?? '')
    return p && !writable(p, e.cwd, ctx.rec, ctx.root) ? deny(`write outside your allowed paths: ${p} (allowed: ${ctx.rec.allowedPaths.join(', ') || 'none'})`) : 0
  }
  return 0
}

function logEvent(root: string, event: object): void {
  const file = join(root, '.superpowers/runs/events.jsonl')
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n')
}

function intervention(e: any): number {
  const ctx = context(e.cwd ?? '')
  const prompt = String(e.prompt ?? '')
  if (!ctx || /^\[(agent-brief|manager round \d+)\]/.test(prompt)) return 0
  const state = readState(ctx.root)
  state.sessions[ctx.name].ownerInterventions += 1
  writeState(ctx.root, state)
  logEvent(ctx.root, { name: ctx.name, kind: 'owner-prompt', prompt: prompt.slice(0, 500) })
  return 0
}

function attention(e: any): number {
  const ctx = context(e.cwd ?? '')
  if (!ctx) return 0
  logEvent(ctx.root, { name: ctx.name, kind: e.notification_type ?? e.type ?? 'attention' })
  if (!process.env.TMUX) return 0
  const tmux = process.env.AGENT_TMUX_BIN || 'tmux'
  const titles = Bun.spawnSync([tmux, 'list-panes', '-a', '-F', '#{pane_title}']).stdout.toString().split('\n')
  const agentPanes = titles.filter((t) => t.startsWith('agent:'))
  if (agentPanes.includes(`agent:${ctx.name}`) || agentPanes.length >= MAX_PANES) return 0
  const pane = Bun.spawnSync([tmux, 'split-window', '-h', '-l', '80', '-P', '-F', '#{pane_id}', `claude attach ${ctx.rec.sessionId.slice(0, 8)}`]).stdout.toString().trim()
  if (pane) Bun.spawnSync([tmux, 'select-pane', '-t', pane, '-T', `agent:${ctx.name}`])
  return 0
}

const handlers: Record<string, (e: any) => number> = { guard, intervention, attention }
const kind = process.argv[2] ?? ''
const payload = JSON.parse((await Bun.stdin.text()) || '{}')
process.exit(handlers[kind] ? handlers[kind](payload) : 0)
