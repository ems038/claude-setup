import type { On } from 'claude-code'
import { applyDecision, mapAnswer, OPTIONS, questionText, serial } from '../src/decide.ts'
import {
  COMMIT_DENY, ESCAPE_DENY, RALPH_DENY, RUNS_DENY, STOP_DENY,
  isCommitCommand, isEscapeCommand, isGuardedMcpTool, isRalphSkill, isRalphStart, ralphArgsProblem, toRepoPath, touchesRuns,
} from '../src/guards.ts'
import { Ledger, type AgentStats } from '../src/ledger.ts'
import { completionText, MANAGER_SYSTEM, parseVerdict } from '../src/manager.ts'
import { agentsModel } from '../src/models/agents.ts'
import { emptyFiles, filesModel, parseGitStatus, touch } from '../src/models/files.ts'
import { emptyTasks, taskReducer } from '../src/models/tasks.ts'
import { agentIdentity } from '../src/names.ts'
import { buildPacket } from '../src/packet.ts'
import { allowedPaths, PHASE_FILE, parsePhase, spawnDecision } from '../src/phase.ts'
import { nextFib, pointsOf, taskBudget, taskPoints } from '../src/points.ts'
import { ROSTER } from '../src/roster.ts'
import { state } from '../src/state.ts'
import { AgentsPane } from '../src/ui/organisms/AgentsPane.ts'
import { FilesPane } from '../src/ui/organisms/FilesPane.ts'
import { OverviewPane } from '../src/ui/organisms/OverviewPane.ts'
import { bandModel, ProgressBand } from '../src/ui/organisms/ProgressBand.ts'
import { evaluateCall, evaluateStep, type Trigger } from '../src/watchdog.ts'

type Api = Parameters<Parameters<On>[2]>[0]

const DASHBOARD_URL = 'http://localhost:4981'
// An agent the harness no longer lists and that has done nothing for this long has ended.
const IDLE_DONE_MS = 120_000
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const TASK_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TodoWrite'])

const ledger = new Ledger()
const pending = new Map<string, Trigger>()
const pointsOverride: Record<string, number> = {}
let incidents: string[] = []
let mainTasks = emptyTasks()
const files = emptyFiles()

const specOf = (role: string) => (Object.hasOwn(ROSTER, role) ? ROSTER[role] : undefined)
const budgetOf = (s: AgentStats) => taskBudget(state.header, s.task, specOf(s.role) ?? ROSTER.implementer)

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
    state.header.story_points = { ...(state.header.story_points ?? {}), ...pointsOverride }
  } catch (err) {
    state.header = null
    state.headerError = String(err instanceof Error ? err.message : err)
    try { $.ui.status(`agent-governor: ${state.headerError} — spawns denied until fixed`) } catch { /* no surface */ }
  }
}

async function refreshFiles($: Api): Promise<void> {
  try {
    const git = await $.process.run(['git', 'status', '--porcelain=v1', '-b'], { cwd: state.cwd, timeoutMs: 5000 })
    files.git = git.exitCode === 0 ? parseGitStatus(git.stdout) : { branch: '', dirty: new Set() }
    files.listing.clear()
    for (const dir of [files.dir, ...files.expanded]) {
      const entries = await $.fs.list(dir || '.')
      files.listing.set(dir, entries.filter((x) => x.kind !== 'other').map((x) => ({ name: x.name, kind: x.kind, size: x.size })))
    }
  } catch { /* best effort */ }
  redraw($)
}

// Manager: only on a trigger, only a ≤ 3k-token packet; always pauses and asks Matej.
async function handleIncident($: Api, s: AgentStats, t: Trigger): Promise<{ deny: string } | null> {
  return serial(async () => {
    s.state = 'paused'
    redraw($)
    const h = state.header
    const packet = buildPacket(s, t, {
      goal: h ? `${h.name}: task ${s.task}${h.task_titles?.[s.task.slice(1)] ? ` — ${h.task_titles[s.task.slice(1)]}` : ''}` : s.task,
      allowed: allowedPaths(h, s.task), points: pointsOf(budgetOf(s)), spent: pointsOf(s.task.startsWith('T') ? ledger.taskTokens(s.task) : s.tokens),
    })
    let raw: string | null = null
    let error: string | null = null
    try { ({ raw, error } = completionText(await $.model.complete({ model: 'opus', system: MANAGER_SYSTEM, prompt: packet, maxTokens: 400 }))) } catch (err) { error = String(err) }
    const verdict = parseVerdict(raw, error, t)
    const answer = await $.ui.ask(questionText(s, t, verdict), { header: 'Supervisor', options: OPTIONS })
    const decision = mapAnswer(answer)
    if (decision.kind === 'raise' && s.task.startsWith('T')) {
      pointsOverride[s.task.slice(1)] = nextFib(taskPoints(h, s.task))
      if (h) h.story_points = { ...(h.story_points ?? {}), ...pointsOverride }
    }
    incidents = [...incidents, `${s.role}·${s.task} ${t.kind} → ${decision.kind}`].slice(-5)
    try {
      const log = '.superpowers/runs/incidents.jsonl'
      const prev = (await $.fs.exists(log)) ? await $.fs.read(log) : ''
      await $.fs.write(log, `${prev}${JSON.stringify({ at: new Date().toISOString(), agent: `${s.role}·${s.task}`, trigger: t, verdict, decision })}\n`)
    } catch { /* best effort */ }
    const out = applyDecision(s, decision)
    redraw($)
    return out
  })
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
    await $.command.register({ name: 'files', description: 'Open the Files pane' })
    await $.command.register({ name: 'overview', description: 'Open the Overview pane (agents, progress, files)' })
    try {
      const term = (await $.env.get('TERM_PROGRAM')) ?? ''
      pixels = /ghostty|kitty/i.test(term) && !(await $.env.get('TMUX'))
    } catch { pixels = false }
    await openPane($, 'overview', 'Overview')
    if (state.header?.approved_by_matej) await openPane($, 'agent-board', 'Agents')
    $.clock.every(1000, () => { if (ledger.list().some((a) => a.state === 'running')) redraw($) })
    return next(e)
  }).catch(failOpen)

  // The ralph token is armed only by Matej's own keystroke, only for a valid start, and only for this turn.
  on('command.run', async ($, e, next) => {
    const panes: Record<string, [string, string]> = { 'agents-board': ['agent-board', 'Agents'], files: ['files', 'Files'], overview: ['overview', 'Overview'] }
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

  on('agent.spawn', async ($, e, next) => {
    await loadHeader($)
    if (state.headerError) return { deny: `Run header invalid (${state.headerError}). Ask Matej to fix ${PHASE_FILE}.` }
    const decision = spawnDecision(state.header, e.description, ledger.phaseTokens)
    if (!decision.allow) return { deny: decision.reason }
    // Every spawn is shown on the board, built-in or undefined roles included.
    const who = agentIdentity(e.description, e.subagentType)
    const spec = decision.managed && who.managed ? specOf(who.role) : undefined
    const res = await next(spec ? { ...e, model: spec.model } : e)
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
      const s = ledger.recordStep(e.agentId, res.usage, res.answer)
      const t = evaluateStep(s, s.task.startsWith('T') ? ledger.taskTokens(s.task) : s.tokens, budgetOf(s))
      if (t) pending.set(e.agentId, t)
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
    if (typeof fp === 'string') { touch(files, e.tool, toRepoPath(fp, state.cwd)); redraw($) }

    if (!e.agentId) {
      if (TASK_TOOLS.has(e.tool)) { mainTasks = taskReducer(mainTasks, e.tool, input); redraw($) }
      if (WRITE_TOOLS.has(e.tool)) { const r = await next(e); void refreshFiles($); return r }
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
    const t = pending.get(e.agentId) ?? evaluateCall(s, { cmd: cmd || undefined, file }, allowedPaths(state.header, s.task))
    if (t) {
      pending.delete(e.agentId)
      const out = await handleIncident($, s, t)
      if (out) return out
    }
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
    const usage = await $.session.usage()
    const m = agentsModel({ agents: ledger.list(), header: state.header, taskTokens: (t) => ledger.taskTokens(t), now: Date.now(), window: usage.context.window || 200_000, incidents })
    return AgentsPane($.ui.resolve(e) as never, m, e.props.bodyColumns, surfaceOf(e.surface), DASHBOARD_URL) as never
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

  on('ui.render', { component: 'Pane', requestId: 'files' }, async ($, e) => {
    if (!files.listing.size) await refreshFiles($)
    const project = state.cwd.split('/').pop() || 'project'
    return FilesPane($.ui.resolve(e) as never, filesModel(files, project), {
      refresh: () => void refreshFiles($),
      collapseAll: () => { files.expanded.clear(); redraw($) },
      toggleSizes: () => { files.showSizes = !files.showSizes; redraw($) },
      up: () => { files.dir = files.dir.includes('/') ? files.dir.slice(0, files.dir.lastIndexOf('/')) : ''; void refreshFiles($) },
      home: () => { files.dir = ''; files.expanded.clear(); void refreshFiles($) },
      toggleHidden: () => { files.showHidden = !files.showHidden; redraw($) },
      find: (text) => { files.filter = text; redraw($) },
      openDir: (path) => { if (files.expanded.has(path)) files.expanded.delete(path); else files.expanded.add(path); void refreshFiles($) },
    }) as never
  })

  on('ui.render', { component: 'Pane', requestId: 'overview' }, async ($, e) => {
    if (!files.git.branch && !files.listing.size) await refreshFiles($)
    const usage = await $.session.usage()
    const a = agentsModel({ agents: ledger.list(), header: state.header, taskTokens: (t) => ledger.taskTokens(t), now: Date.now(), window: usage.context.window || 200_000, incidents })
    const project = state.cwd.split('/').pop() || 'project'
    return OverviewPane($.ui.resolve(e) as never, a, bandModel(mainTasks, state.header?.name ?? null), filesModel(files, project), e.props.bodyColumns, surfaceOf(e.surface)) as never
  })
}
