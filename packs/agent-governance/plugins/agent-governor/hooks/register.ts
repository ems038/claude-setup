import type { On } from 'claude-code'
import {
  COMMIT_DENY, ESCAPE_DENY, RALPH_DENY, RUNS_DENY, STOP_DENY,
  isCommitCommand, isEscapeCommand, isGuardedMcpTool, isRalphSkill, isRalphStart, ralphArgsProblem, toRepoPath, touchesRuns,
} from '../src/guards.ts'
import { Ledger } from '../src/ledger.ts'
import { type AgentsModel, agentsModel } from '../src/models/agents.ts'
import { emptyTasks, taskReducer } from '../src/models/tasks.ts'
import { agentIdentity } from '../src/names.ts'
import { PHASE_FILE, parsePhase } from '../src/phase.ts'
import { ROSTER } from '../src/roster.ts'
import { type BoardRow, loadSessions, spawnDeny } from '../src/sessions.ts'
import { state } from '../src/state.ts'
import { AgentsPane } from '../src/ui/organisms/AgentsPane.ts'
import { OverviewPane } from '../src/ui/organisms/OverviewPane.ts'
import { bandModel, ProgressBand } from '../src/ui/organisms/ProgressBand.ts'

type Api = Parameters<Parameters<On>[2]>[0]

const DASHBOARD_URL = 'http://localhost:4981'
// An agent the harness no longer lists and that has done nothing for this long has ended.
const IDLE_DONE_MS = 120_000
const SESSIONS_EVERY_MS = 3000
const SESSIONS_FILE = '.superpowers/runs/sessions.json' // agent-board's run state (bin/lib/state.ts)
const SESSION_PANES = new Set(['agent-board', 'overview'])
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const TASK_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TodoWrite'])

// In-process helpers only (built-ins, paper-review workflow agents); roster roles run as sessions (agent-board).
const ledger = new Ledger()
let mainTasks = emptyTasks()
let sessions: BoardRow[] | null = null // null until the first `agent-board --json` read

const specOf = (role: string) => (Object.hasOwn(ROSTER, role) ? ROSTER[role] : undefined)

// Mods rule: `$` never crosses an import — every API call stays in this file.
// Transparent body: the pane sits on the terminal's own background instead of a grey panel.
const openPane = ($: Api, id: string, title: string) => $.ui.open({ id, title, backgroundColor: 'transparent' })
// Ghostty and kitty draw real pixels; inside tmux the protocol needs passthrough, so stay on cells there.
let pixels = false
const surfaceOf = (surface: string) => (surface === 'terminal' && pixels ? 'terminal-pixels' : surface)

function redraw($: Api): void {
  try { $.ui.invalidate('ui.render') } catch { /* no surface */ }
}

async function loadHeader($: Api): Promise<void> {
  state.headerError = null
  try {
    state.cwd = await $.session.cwd()
    if (!(await $.fs.exists(PHASE_FILE))) { state.header = null; return }
  } catch { state.header = null; return }
  try {
    state.header = parsePhase(await $.fs.read(PHASE_FILE))
  } catch (err) {
    state.header = null
    state.headerError = String(err instanceof Error ? err.message : err)
    try { $.ui.status(`agent-governor: ${state.headerError} in ${PHASE_FILE}`) } catch { /* no surface */ }
  }
}

async function refreshSessions($: Api): Promise<void> {
  // No run state, no sessions: an idle project starts no agent-board process per poll.
  let hasRun = true
  try { hasRun = await $.fs.exists(SESSIONS_FILE) } catch { /* unknown: poll as before */ }
  sessions = hasRun
    ? await loadSessions(async (cmd) => {
      const r = await $.process.run(cmd, { cwd: state.cwd, timeoutMs: 5000 })
      if (r.exitCode !== 0) throw new Error(r.stderr.trim() || `exit ${r.exitCode}`)
      return r.stdout
    }, sessions)
    : []
  redraw($)
}

async function sessionsModel($: Api): Promise<AgentsModel> {
  if (!sessions) await refreshSessions($)
  const usage = await $.session.usage()
  return agentsModel({ agents: ledger.list(), sessions: sessions ?? [], header: state.header, taskTokens: (t) => ledger.taskTokens(t), now: Date.now(), window: usage.context.window || 200_000 })
}

let failures = 0
function failOpen($: { ui: { status: (t?: string) => void } }, e: unknown, next: (e: never) => unknown) {
  failures += 1
  try { $.ui.status(`agent-governor: ${failures} hook error(s), governance off for those calls`) } catch { /* no surface */ }
  return next(e as never)
}

export function register(on: On): void {
  on('session.start', async ($, e, next) => {
    await loadHeader($)
    await $.command.register({ name: 'agents-board', description: 'Open the Agents pane' })
    await $.command.register({ name: 'overview', description: 'Open the Overview pane (agents, progress)' })
    try {
      const term = (await $.env.get('TERM_PROGRAM')) ?? ''
      pixels = /ghostty|kitty/i.test(term) && !(await $.env.get('TMUX'))
    } catch { pixels = false }
    await openPane($, 'overview', 'Overview')
    if (state.header?.approved_by_matej) await openPane($, 'agent-board', 'Agents')
    $.clock.every(1000, () => { if (ledger.list().some((a) => a.state === 'running')) redraw($) })
    // agent-board only while a pane that shows sessions is on screen.
    $.clock.every(SESSIONS_EVERY_MS, async () => {
      try { if ((await $.ui.panes()).some((p) => SESSION_PANES.has(p.id) && p.isPlaced)) await refreshSessions($) } catch { /* next tick */ }
    })
    return next(e)
  }).catch(failOpen)

  // The ralph token is armed only by Matej's own keystroke, only for a valid start, and only for this turn.
  on('command.run', async ($, e, next) => {
    const panes: Record<string, [string, string]> = { 'agents-board': ['agent-board', 'Agents'], overview: ['overview', 'Overview'] }
    if (Object.hasOwn(panes, e.command)) {
      await openPane($, panes[e.command][0], panes[e.command][1])
      return {}
    }
    if (!isRalphStart(e.command)) return next(e)
    if (e.origin.kind !== 'composer') return { text: RALPH_DENY }
    const problem = ralphArgsProblem(e.args)
    if (problem) return { text: problem }
    state.ralphToken = true
    return next(e)
  }).catch(failOpen)

  on('turn.complete', async ($, e, next) => {
    state.ralphToken = false
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') mainTasks = emptyTasks()
    return next(e)
  })

  // Dev roster roles run as their own sessions (agent-spawn); built-in helpers and the paper-review team
  // (workflows/paper-review.js) run in-process.
  on('agent.spawn', async ($, e, next) => {
    const deny = spawnDeny(e.subagentType)
    if (deny) return { deny }
    await loadHeader($)
    // Every helper spawn is shown on the board.
    const who = agentIdentity(e.description, e.subagentType)
    const res = await next(e)
    if (res.agentId) {
      ledger.register(res.agentId, who.role, who.task, res.model ?? '?', specOf(who.role), who.title)
      await openPane($, 'agent-board', 'Agents')
    }
    redraw($)
    return res
  }).catch(failOpen)

  on('turn.step', async function* ($, e, next) {
    const res = yield* next(e)
    if (e.agentId) {
      ledger.recordStep(e.agentId, res.usage, res.answer)
      redraw($)
    }
    return res
  })

  on('classic.SubagentStop', async ($, e, next) => {
    // The hook names the agent `agent_id`; the bus names it `agentId`. Either ends it.
    const stop = e as { agent_id?: string; agentId?: string }
    const id = String(stop.agent_id ?? stop.agentId ?? '')
    if (id) ledger.finish(id, 'done')
    redraw($)
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    if (e.tool === 'Skill' && isRalphSkill(String(input.skill ?? ''))) {
      if (e.agentId || !state.ralphToken) return { deny: RALPH_DENY }
      const problem = ralphArgsProblem(String(input.args ?? ''))
      if (problem) return { deny: problem }
      state.ralphToken = false
    }
    const fp = input.file_path ?? input.notebook_path

    if (!e.agentId) {
      if (TASK_TOOLS.has(e.tool)) { mainTasks = taskReducer(mainTasks, e.tool, input); redraw($) }
      return next(e)
    }

    if (isGuardedMcpTool(e.tool)) return { deny: ESCAPE_DENY }
    const cmd = e.tool === 'Bash' ? String(input.command ?? '') : ''
    if (cmd && isCommitCommand(cmd)) return { deny: COMMIT_DENY }
    if (cmd && isEscapeCommand(cmd)) return { deny: ESCAPE_DENY }
    if (cmd && touchesRuns(cmd)) return { deny: RUNS_DENY }
    if (WRITE_TOOLS.has(e.tool) && touchesRuns(String(fp ?? ''))) return { deny: RUNS_DENY }

    const s = ledger.ensure(e.agentId)
    if (s.state === 'stopped') return { deny: STOP_DENY }
    if (TASK_TOOLS.has(e.tool)) ledger.recordTask(e.agentId, e.tool, input)
    const file = WRITE_TOOLS.has(e.tool) && typeof fp === 'string' ? toRepoPath(fp, state.cwd) : undefined
    const summary = cmd ? `Bash: ${cmd.slice(0, 140)}` : `${e.tool}: ${String(fp ?? input.pattern ?? input.path ?? '').slice(0, 140)}`
    ledger.recordCall(e.agentId, summary, cmd || undefined, file)
    return next(e)
  }).catch(failOpen)

  on('ui.render', { component: 'Pane', requestId: 'agent-board' }, async ($, e) => {
    const known = await $.agent.list()
    for (const a of known) {
      if (a.status === 'completed') ledger.finish(a.id, 'done')
      if (a.status === 'failed' || a.status === 'killed') ledger.finish(a.id, 'stopped')
    }
    // A foreground agent that ended is no longer listed and its stop event may never have reached us: without
    // this it stays "running" on the board with its clock counting for days.
    ledger.sweep(new Set(known.map((a) => a.id)), IDLE_DONE_MS)
    return AgentsPane($.ui.resolve(e) as never, await sessionsModel($), e.props.bodyColumns, surfaceOf(e.surface), DASHBOARD_URL) as never
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    const m = bandModel(mainTasks, state.header?.name ?? null)
    if (!m) return below
    const E = $.ui.resolve(e) as never as { Box: (p: object) => unknown }
    return E.Box({ flexDirection: 'column', children: [ProgressBand(E as never, m, e.props.bodyColumns), below] }) as never
  })

  // A heads-up note (you-should-know) gets an amber frame so it stands apart from the transcript.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    const band = await next(e)
    if (e.props.isCollapsed || !e.props.rows.some((r) => r.plugin.includes('you-should-know'))) return band
    const E = $.ui.resolve(e) as never as { Box: (p: object) => unknown }
    return E.Box({ borderStyle: 'round', borderColor: '#e0af68', paddingX: 1, flexDirection: 'column', children: [band] }) as never
  })

  on('ui.render', { component: 'Pane', requestId: 'overview' }, async ($, e) => {
    return OverviewPane($.ui.resolve(e) as never, await sessionsModel($), bandModel(mainTasks, state.header?.name ?? null), e.props.bodyColumns, surfaceOf(e.surface)) as never
  })
}
