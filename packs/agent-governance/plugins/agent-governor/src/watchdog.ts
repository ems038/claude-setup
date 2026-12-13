import type { AgentStats } from './ledger.ts'
import { normalizeCommand } from './guards.ts'
import { matchesGlob } from './phase.ts'
import { pointsOf } from './points.ts'

// Pauses only on: story points spent (with slack), loop, scope.
// Turns never pause an agent (Matej, 2026-12-05 and 2026-12-07): what is limited is rounds, the hand-backs to the
// manager or another agent, and those are counted by the orchestrator, not here. The old "stall" trigger (N turns
// without a file write) was a turn count under another name and paused agents that were reading or waiting on
// their own background work; it is gone. Turns are shown in the pane; maxTurns in the role stays the hard stop.
export const LOOP_REPEAT = 4
// Points are a loose guard against runaway spend, not a budget: pause one scale step (~φ) past them.
export const POINTS_SLACK = 1.6

export type Trigger = { kind: 'points' | 'scope' | 'loop'; detail: string }

function once(s: AgentStats, t: Trigger): Trigger | null {
  const key = t.kind === 'scope' || t.kind === 'loop' ? `${t.kind}:${t.detail}` : t.kind
  if (s.fired.includes(key)) return null
  s.fired.push(key)
  return t
}

export function evaluateStep(s: AgentStats, taskTokens: number, taskBudget: number): Trigger | null {
  if (taskTokens >= taskBudget * POINTS_SLACK) {
    const hit = once(s, { kind: 'points', detail: `task ${s.task} spent ${pointsOf(taskTokens)} of ${pointsOf(taskBudget)} SP` })
    if (hit) return hit
  }
  return null
}

export function evaluateCall(s: AgentStats, call: { cmd?: string; file?: string }, allowed: string[] | null): Trigger | null {
  if (call.file && allowed && !allowed.some((g) => matchesGlob(call.file as string, g))) {
    return once(s, { kind: 'scope', detail: `write to ${call.file} outside ${allowed.join(', ')}` })
  }
  if (call.cmd) {
    const key = normalizeCommand(call.cmd)
    if ((s.cmdCounts[key] ?? 0) >= LOOP_REPEAT) return once(s, { kind: 'loop', detail: `"${key.slice(0, 80)}" ×${s.cmdCounts[key]}` })
  }
  return null
}
