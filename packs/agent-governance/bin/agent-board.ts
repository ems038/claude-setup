#!/usr/bin/env bun
// agent-board [--json | --counts] [--watch <seconds>]
// Structured overview of the agent sessions of this project: run state + `claude agents` + meter.
// With --watch inside tmux it also opens an attach pane for agents that are blocked or waiting
// (agent sessions run outside tmux, so their own hooks cannot).
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { METER_DIR, readMeter } from './lib/meter.ts'
import { projectRoot } from './lib/cli.ts'
import { ACTIVE, MAX_PANES, MAX_ROUNDS, readState, SESSIONS_FILE, shortId, TOKENS_PER_POINT, type SessionRecord } from './lib/state.ts'

export type BoardRow = {
  name: string; role: string; task: string; sessionId: string; state: string; waitingFor: string | null; round: number
  spSpent: number | null; spTotal: number; status: SessionRecord['status']; branch: string; lastReport: string | null; interventions: number
}
type AgentRow = { id?: string; sessionId?: string; state?: string | null; waitingFor?: string | null }

function lastReport(worktree: string): string | null {
  const report = join(worktree, '.claude/agent-report.json')
  const question = join(worktree, '.claude/agent-question.md')
  try {
    if (existsSync(question)) return `Q: ${readFileSync(question, 'utf8').trim().split('\n')[0]}`
    if (existsSync(report)) return String(JSON.parse(readFileSync(report, 'utf8')).summary ?? '').split('\n')[0] || null
  } catch { /* unreadable report: show nothing */ }
  return null
}

export function boardRows(root: string, agents: AgentRow[], meterDir: string): BoardRow[] {
  return Object.values(readState(root).sessions).map((rec) => {
    const agent = agents.find((a) => a.sessionId === rec.sessionId || a.id === shortId(rec.sessionId))
    const meter = readMeter(meterDir, rec.sessionId)
    return {
      name: rec.name, role: rec.role, task: rec.task, sessionId: rec.sessionId,
      state: agent?.state ?? '-', waitingFor: agent?.waitingFor ?? null, round: rec.round,
      spSpent: meter ? Math.round((meter.tokens / TOKENS_PER_POINT) * 10) / 10 : null, spTotal: rec.storyPoints,
      status: !agent && ACTIVE.has(rec.status) ? 'lost' : rec.status, branch: rec.branch,
      lastReport: lastReport(rec.worktree), interventions: rec.ownerInterventions,
    }
  })
}

/** What agent-meter forwards to aios: board rows of the runs the listed sessions were launched from
 * (their cwd is the project root). Merged rows, every other Claude session on the machine and local-only
 * projects (`.claude/vault.json`: client NDA, employer, personal finance) stay local. */
export function forwardPayload(agents: (AgentRow & { cwd?: string })[], meterDir: string): { agents: BoardRow[]; meters: Record<string, never> } {
  const cwds = new Set(agents.map((a) => a.cwd).filter((c): c is string => !!c))
  const roots = [...cwds].filter((c) => existsSync(join(c, SESSIONS_FILE)) && !existsSync(join(c, '.claude/vault.json')))
  const rows = roots.flatMap((root) => boardRows(root, agents, meterDir))
  return {
    agents: rows.filter((r) => r.status !== 'merged').map((r) => ({ ...r, lastReport: r.lastReport === null ? null : clean(r.lastReport).slice(0, 200) })),
    meters: {},
  }
}

// agent-controlled text: strip C0/C1 controls so a report cannot drive the terminal (OSC 52 etc.)
const clean = (s: string) => s
  .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, '') // OSC … BEL/ST
  .replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, '') // CSI
  .replace(/[\x00-\x1f\x7f-\x9f]/g, '')
const cell = (raw: string, w: number) => { const s = clean(raw); return s.length > w ? s.slice(0, w - 1) + '…' : s.padEnd(w) }

export function renderTable(rows: BoardRow[]): string {
  const line = (n: string, st: string, r: string, sp: string, status: string, rep: string) =>
    `${cell(n, 24)} ${cell(st, 8)} ${cell(r, 3)} ${cell(sp, 9)} ${cell(status, 8)} ${cell(rep, 22)}`.trimEnd()
  return [line('agent', 'state', 'rnd', 'SP', 'status', 'last report'),
    ...rows.map((r) => line(r.name, r.waitingFor ? `wait:${r.waitingFor}` : r.state, `${r.round}/${MAX_ROUNDS}`,
      `${r.spSpent ?? '?'}/${r.spTotal}`, r.status, r.lastReport ?? ''))].join('\n')
}

export function counts(rows: BoardRow[]): string {
  const n = (s: string) => rows.filter((r) => r.state === s).length
  return `W${n('working')} B${n('blocked')} D${n('done')}`
}

export function attentionPanes(rows: BoardRow[], tmux: (args: string[]) => string): void {
  // panes are tagged with the @agent option: `claude attach` rewrites pane titles
  const open = tmux(['list-panes', '-a', '-F', '#{@agent}']).split('\n').filter(Boolean)
  let free = MAX_PANES - open.length
  for (const r of rows) {
    if (free <= 0) return
    if (r.status !== 'running' || !(r.state === 'blocked' || r.waitingFor) || open.includes(r.name)) continue
    const id = shortId(r.sessionId)
    if (!/^[A-Za-z0-9_-]{8}$/.test(id)) continue // goes into a shell command line
    if (Number(tmux(['display-message', '-p', '#{pane_height}']).trim()) < 40) return // keep both panes ≥ 20 rows
    const pane = tmux(['split-window', '-v', '-l', '20', '-P', '-F', '#{pane_id}', `claude attach ${id}`]).trim()
    if (pane) tmux(['set-option', '-p', '-t', pane, '@agent', r.name])
    free--
  }
}

/** `claude agents` only when the run state has sessions: polling an idle project starts no claude process. */
export function listAgents(root: string, spawn = (argv: string[]) => Bun.spawnSync(argv).stdout.toString()): AgentRow[] {
  if (!Object.keys(readState(root).sessions).length) return []
  try { return JSON.parse(spawn(['claude', 'agents', '--json', '--cwd', root]) || '[]') } catch { return [] }
}

if (import.meta.main) {
  const argv = process.argv.slice(2)
  const root = await projectRoot()
  const watch = argv.includes('--watch') ? Number(argv[argv.indexOf('--watch') + 1] ?? 3) : 0
  const tmux = (args: string[]) => Bun.spawnSync(['tmux', ...args]).stdout.toString()
  const once = () => {
    const rows = boardRows(root, listAgents(root), METER_DIR)
    if (argv.includes('--json')) return console.log(JSON.stringify(rows))
    if (argv.includes('--counts')) return console.log(counts(rows))
    if (watch) process.stdout.write('\x1b[2J\x1b[H')
    console.log(renderTable(rows))
    if (watch && process.env.TMUX) attentionPanes(rows, tmux)
  }
  once()
  if (watch) setInterval(once, watch * 1000)
}
