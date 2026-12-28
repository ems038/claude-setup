// One enforcement pass, run by agent-meter after each poll: every running agent session whose
// spend is over 1.6× its story points is stopped once (resumable), marked paused and logged.
// Roots come from the cwds `claude agents --json` reports (see runRoots).
import type { RunClaude } from './agent-spawn.ts'
import { readMeter, spState } from './lib/meter.ts'
import { logEvent, readState, runRoots, shortId, updateSession } from './lib/state.ts'

export type EnforceDeps = { runClaude: RunClaude }

export async function enforceAll(agents: { sessionId?: string; cwd?: string }[], meterDir: string, deps: EnforceDeps): Promise<string[]> {
  const paused: string[] = []
  for (const root of runRoots(agents)) {
    let state
    try { state = readState(root) } catch { continue }
    for (const rec of Object.values(state.sessions)) {
      if (rec.status !== 'running') continue
      const meter = readMeter(meterDir, rec.sessionId)
      if (!meter || spState(meter.tokens, rec.storyPoints) !== 'over') continue
      await deps.runClaude(['stop', shortId(rec.sessionId)], root)
      updateSession(root, rec.name, { status: 'paused' })
      logEvent(root, { name: rec.name, kind: 'over-budget', tokens: meter.tokens, storyPoints: rec.storyPoints })
      paused.push(rec.name)
    }
  }
  return paused
}
