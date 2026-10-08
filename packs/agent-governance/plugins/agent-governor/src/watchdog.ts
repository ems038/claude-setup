import type { AgentStats } from './ledger.ts'
import { normalizeCommand } from './guards.ts'
import { matchesGlob } from './phase.ts'
import { pointsOf } from './points.ts'

// Pauses only on: story points spent, loop, scope, stall (Matej, 2026-10-08).
// Turns and context are shown in the pane; maxTurns stays the hard cap.
export const LOOP_REPEAT = 4
export const STALL_TURNS = 8

export type Trigger = { kind: 'points' | 'scope' | 'loop' | 'stall'; detail: string }

function once(s: AgentStats, t: Trigger): Trigger | null {
  const key = t.kind === 'scope' || t.kind === 'loop' ? `${t.kind}:${t.detail}` : t.kind
  if (s.fired.includes(key)) return null
  s.fired.push(key)
  return t
}

export function evaluateStep(s: AgentStats, taskTokens: number, taskBudget: number): Trigger | null {
  if (taskTokens >= taskBudget) {
    const hit = once(s, { kind: 'points', detail: `task ${s.task} spent ${pointsOf(taskTokens)} of ${pointsOf(taskBudget)} SP` })
    if (hit) return hit
  }
  if (s.turns - s.lastWriteTurn > STALL_TURNS) return once(s, { kind: 'stall', detail: `${s.turns - s.lastWriteTurn} turns without a file write` })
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
