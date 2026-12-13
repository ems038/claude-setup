// One enforcement pass, run by agent-meter after each poll: every running agent session whose
// spend is over 1.6× its story points is stopped once (resumable), marked paused and logged.
// The root of a session is the cwd `claude agents --json` reports (where it was launched).
import type { RunClaude } from './agent-spawn.ts'
import { readMeter, spState } from './lib/meter.ts'
import { logEvent, readState, shortId, updateSession } from './lib/state.ts'

export type EnforceDeps = { runClaude: RunClaude }

export async function enforceAll(agents: { sessionId?: string; cwd?: string }[], meterDir: string, deps: EnforceDeps): Promise<string[]> {
  const paused: string[] = []
  for (const root of new Set(agents.map((a) => a.cwd).filter((c): c is string => !!c))) {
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
