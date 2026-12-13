// One enforcement pass, run by agent-meter after each poll: every running agent session whose
// spend is over 1.6× its story points is stopped once (resumable), marked paused and logged.
// The root of a session is the cwd `claude agents --json` reports (where it was launched).
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ClaudeResult } from './agent-spawn.ts'
import { readMeter, spState } from './lib/meter.ts'
import { readState, writeState } from './lib/state.ts'

export type EnforceDeps = { runClaude: (args: string[], cwd: string) => Promise<ClaudeResult> }

export async function enforceAll(agents: { sessionId?: string; cwd?: string }[], meterDir: string, deps: EnforceDeps): Promise<string[]> {
  const paused: string[] = []
  for (const root of new Set(agents.map((a) => a.cwd).filter((c): c is string => !!c))) {
    let state
    try { state = readState(root) } catch { continue }
    for (const rec of Object.values(state.sessions)) {
      if (rec.status !== 'running') continue
      const meter = readMeter(meterDir, rec.sessionId)
      if (!meter || spState(meter.tokens, rec.storyPoints) !== 'over') continue
      await deps.runClaude(['stop', rec.sessionId.slice(0, 8)], root)
      const fresh = readState(root)
      fresh.sessions[rec.name] = { ...fresh.sessions[rec.name], status: 'paused' }
      writeState(root, fresh)
      mkdirSync(join(root, '.superpowers/runs'), { recursive: true })
      appendFileSync(join(root, '.superpowers/runs/events.jsonl'), JSON.stringify({ ts: new Date().toISOString(), name: rec.name, kind: 'over-budget', tokens: meter.tokens, storyPoints: rec.storyPoints }) + '\n')
      paused.push(rec.name)
    }
  }
  return paused
}
