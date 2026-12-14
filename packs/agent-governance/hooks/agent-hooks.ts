// Hooks that run inside agent background sessions (see agent-hook.sh). The agent is found from
// CLAUDE_PROJECT_DIR (<root>/.claude/worktrees/<name>) and its record in <root>/.superpowers/runs.
//   guard        PreToolUse: no push/PR/spawn, writes only inside the agent's allowed paths
//   intervention UserPromptSubmit: untagged prompts are the owner's; counted, never a round
//   attention    Notification: logged; inside tmux opens an attach pane (max 3)
import { existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { logEvent, MAX_PANES, pathPrefix, readState, rootOf, shortId, writeState, type SessionRecord } from '../bin/lib/state.ts'
import { analyze } from './shell.ts'

const OWN_FILES = new Set(['.claude/agent-report.json', '.claude/agent-question.md'])

type Ctx = { root: string; name: string; rec: SessionRecord }
type Lookup = { governed: false } | { governed: true; ctx: Ctx | null }

/** The session's own project dir (set by Claude Code, not by the agent's cd) decides who it is. */
function lookup(): Lookup {
  const at = rootOf(process.env.CLAUDE_PROJECT_DIR ?? '')
  if (!at) return { governed: false }
  try {
    const rec = readState(at.root).sessions[at.name]
    return { governed: true, ctx: rec ? { root: at.root, name: at.name, rec } : null }
  } catch {
    return { governed: true, ctx: null }
  }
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
  // .claude/ holds settings Claude Code reloads live (hooks then run unsandboxed): only the agent's
  // own report/question files, whatever the allowed paths say
  if (rel === '.claude' || rel.startsWith('.claude/')) return OWN_FILES.has(rel)
  return rec.allowedPaths.some((p) => {
    const prefix = pathPrefix(p)
    return prefix !== '' && under(rel, prefix.replace(/\/$/, ''))
  })
}

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

function guard(e: any): number {
  const who = lookup()
  if (!who.governed) return 0
  const touches = e.tool_name === 'Bash' || WRITE_TOOLS.has(e.tool_name)
  if (!who.ctx) {
    if (!touches) return 0
    console.error('agent-guard: this agent worktree has no readable run record; ask the manager (fail closed)')
    return 2
  }
  const ctx = who.ctx
  const deny = (why: string) => { console.error(`agent-guard (${ctx.name}): ${why}`); return 2 }
  const denyWrite = (p: string) => deny(`write outside your allowed paths: ${p} (allowed: ${ctx.rec.allowedPaths.join(', ') || 'none'})`)
  const cwd = String(e.cwd ?? ctx.rec.worktree)
  const input = e.tool_input ?? {}
  if (e.tool_name === 'Bash') {
    const wt = realish(ctx.rec.worktree)
    const a = analyze(String(input.command ?? ''), cwd, (p) => under(realish(p), wt))
    if (a.forbidden) return deny(a.forbidden)
    for (const t of a.targets) {
      if (!t.cwd && !isAbsolute(t.path)) return denyWrite(`${t.path} (after a cd the guard cannot follow)`)
      if (!writable(t.path, t.cwd ?? cwd, ctx.rec, ctx.root)) return denyWrite(t.path)
    }
    return 0
  }
  if (WRITE_TOOLS.has(e.tool_name)) {
    const p = String(input.file_path ?? input.notebook_path ?? '')
    return p && !writable(p, cwd, ctx.rec, ctx.root) ? denyWrite(p) : 0
  }
  return 0
}

function intervention(e: any): number {
  const who = lookup()
  const ctx = who.governed ? who.ctx : null
  const prompt = String(e.prompt ?? '')
  if (!ctx || /^\[(agent-brief|manager round \d+)\]/.test(prompt)) return 0
  const state = readState(ctx.root)
  state.sessions[ctx.name].ownerInterventions += 1
  writeState(ctx.root, state)
  logEvent(ctx.root, { name: ctx.name, kind: 'owner-prompt', prompt: prompt.slice(0, 500) })
  return 0
}

function attention(e: any): number {
  const who = lookup()
  const ctx = who.governed ? who.ctx : null
  if (!ctx) return 0
  logEvent(ctx.root, { name: ctx.name, kind: e.notification_type ?? e.type ?? 'attention' })
  if (!process.env.TMUX) return 0
  const tmux = process.env.AGENT_TMUX_BIN || 'tmux'
  const titles = Bun.spawnSync([tmux, 'list-panes', '-a', '-F', '#{pane_title}']).stdout.toString().split('\n')
  const agentPanes = titles.filter((t) => t.startsWith('agent:'))
  if (agentPanes.includes(`agent:${ctx.name}`) || agentPanes.length >= MAX_PANES) return 0
  const pane = Bun.spawnSync([tmux, 'split-window', '-h', '-l', '80', '-P', '-F', '#{pane_id}', `claude attach ${shortId(ctx.rec.sessionId)}`]).stdout.toString().trim()
  if (pane) Bun.spawnSync([tmux, 'select-pane', '-t', pane, '-T', `agent:${ctx.name}`])
  return 0
}

const handlers: Record<string, (e: any) => number> = { guard, intervention, attention }
const kind = process.argv[2] ?? ''
try {
  const payload = JSON.parse((await Bun.stdin.text()) || '{}')
  process.exit(handlers[kind] ? handlers[kind](payload) : 0)
} catch (err) {
  // a crashing guard must block (exit 2), the bookkeeping hooks must never block
  console.error(`agent-hooks ${kind}: ${err}`)
  process.exit(kind === 'guard' && lookup().governed ? 2 : 0)
}
