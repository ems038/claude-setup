import type { PhaseHeader } from './phase.ts'
import type { RoleSpec } from './roster.ts'

// Story points on the Fibonacci scale: each step is ~φ (1.618) times the previous one, so a linear
// tokens-per-point rate already gives golden-ratio budgets. Calibrated in Phase 10.
export const FIB = [0, 1, 2, 3, 5, 8, 13, 21, 34]
export const SP_TOKENS = 250_000
export const DEFAULT_POINTS = 3

export function nextFib(points: number): number {
  const i = FIB.findIndex((f) => f > points)
  return i >= 0 ? FIB[i] : Math.round(points * 1.618)
}

export function taskPoints(h: PhaseHeader | null, task: string): number {
  return h?.story_points?.[task.slice(1)] ?? DEFAULT_POINTS
}

// Task-scoped work (T<n>) shares the task's points; gate agents (P<n>) use their role budget.
export function taskBudget(h: PhaseHeader | null, task: string, spec: RoleSpec): number {
  return task.startsWith('T') ? taskPoints(h, task) * SP_TOKENS : spec.budgetTokens
}

export function pointsOf(tokens: number): number {
  return Math.round((tokens / SP_TOKENS) * 10) / 10
}
