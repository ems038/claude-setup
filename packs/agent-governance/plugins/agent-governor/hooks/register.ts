import type { On } from 'claude-code'
import {
  COMMIT_DENY, ESCAPE_DENY, RALPH_DENY, RUNS_DENY,
  isCommitCommand, isEscapeCommand, isGuardedMcpTool, isRalphSkill, isRalphStart, ralphArgsProblem, touchesRuns,
} from '../src/guards.ts'
import { parseAgentName } from '../src/names.ts'
import { PHASE_FILE, parsePhase, spawnDecision } from '../src/phase.ts'
import { ROSTER } from '../src/roster.ts'
import { state } from '../src/state.ts'

type Api = Parameters<Parameters<On>[2]>[0]

const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])

// Mods rule: `$` never crosses an import — API calls stay in this file.
async function loadHeader($: Api): Promise<void> {
  state.headerError = null
  try {
    state.cwd = await $.session.cwd()
    if (!(await $.fs.exists(PHASE_FILE))) {
      state.header = null
      return
    }
  } catch {
    state.header = null
    return
  }
  try {
    state.header = parsePhase(await $.fs.read(PHASE_FILE))
  } catch (err) {
    state.header = null
    state.headerError = String(err instanceof Error ? err.message : err)
    try { $.ui.status(`agent-governor: ${state.headerError} — spawns denied until fixed`) } catch { /* no surface */ }
  }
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
    return next(e)
  }).catch(failOpen)

  // The ralph token is armed only by Matej's own keystroke, only for a valid start, and only for this turn.
  on('command.run', async ($, e, next) => {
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

  on('agent.spawn', async ($, e, next) => {
    await loadHeader($)
    if (state.headerError) return { deny: `Run header invalid (${state.headerError}). Ask Matej to fix ${PHASE_FILE}.` }
    const decision = spawnDecision(state.header, e.description, 0)
    if (!decision.allow) return { deny: decision.reason }
    const id = parseAgentName(e.description)
    const spec = decision.managed && id && Object.hasOwn(ROSTER, id.role) ? ROSTER[id.role] : undefined
    return next(spec ? { ...e, model: spec.model } : e)
  }).catch(failOpen)

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    if (e.tool === 'Skill' && isRalphSkill(String(input.skill ?? ''))) {
      if (e.agentId || !state.ralphToken) return { deny: RALPH_DENY }
      const problem = ralphArgsProblem(String(input.args ?? ''))
      if (problem) return { deny: problem }
      state.ralphToken = false
    }
    if (!e.agentId) return next(e)

    if (isGuardedMcpTool(e.tool)) return { deny: ESCAPE_DENY }
    if (e.tool === 'Bash') {
      const cmd = String(input.command ?? '')
      if (isCommitCommand(cmd)) return { deny: COMMIT_DENY }
      if (isEscapeCommand(cmd)) return { deny: ESCAPE_DENY }
      if (touchesRuns(cmd)) return { deny: RUNS_DENY }
    }
    if (WRITE_TOOLS.has(e.tool) && touchesRuns(String(input.file_path ?? input.notebook_path ?? ''))) return { deny: RUNS_DENY }
    return next(e)
  }).catch(failOpen)
}
