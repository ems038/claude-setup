import { STOP_DENY } from './guards.ts'
import type { AgentStats } from './ledger.ts'
import type { Verdict } from './manager.ts'
import type { Trigger } from './watchdog.ts'

export const OPTIONS = ['Continue', 'Continue, next SP step', 'Stop: return partial result', 'Stop: send back to planner']
export type Decision = { kind: 'continue' } | { kind: 'raise' } | { kind: 'stop'; replan: boolean } | { kind: 'redirect'; text: string }

export function mapAnswer(answer: string): Decision {
  const i = OPTIONS.indexOf(answer)
  if (i === 0) return { kind: 'continue' }
  if (i === 1) return { kind: 'raise' }
  if (i === 2 || i === 3) return { kind: 'stop', replan: i === 3 }
  return { kind: 'redirect', text: answer.trim() }
}

export function questionText(s: AgentStats, t: Trigger, v: Verdict): string {
  return [`${s.role}·${s.task} paused — ${t.kind}: ${t.detail}`, `Manager: ${v.creep ? 'creep' : 'no creep'} (${v.kind}) — ${v.evidence}`,
    `Recommendation: ${v.recommendation}`, 'Pick an option, or type an instruction to redirect the agent.'].join('\n')
}

// 'raise' is applied by the caller (task points → next Fibonacci step); here only the agent state.
export function applyDecision(s: AgentStats, d: Decision): { deny: string } | null {
  s.state = 'running'
  if (d.kind === 'continue') return null
  if (d.kind === 'raise') { s.fired = s.fired.filter((k) => k !== 'points'); return null }
  if (d.kind === 'redirect') return { deny: `Supervisor instruction from Matej: ${d.text}. Adjust your approach and continue.` }
  s.state = 'stopped'
  return { deny: STOP_DENY }
}

let chain: Promise<unknown> = Promise.resolve()
export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}
