export type RoleSpec = {
  model: 'opus' | 'sonnet' | 'haiku'
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  maxTurns: number
  budgetTokens: number // all tokens incl. cache reads, per task
  canWrite: boolean
  taskScoped: boolean // spawned per task (T<n>) rather than per phase gate (P<n>)
}

export const ROSTER: Record<string, RoleSpec> = {
  planner: { model: 'opus', effort: 'xhigh', maxTurns: 40, budgetTokens: 4_000_000, canWrite: false, taskScoped: false },
  explorer: { model: 'sonnet', effort: 'low', maxTurns: 15, budgetTokens: 1_000_000, canWrite: false, taskScoped: true },
  mechanic: { model: 'sonnet', effort: 'low', maxTurns: 30, budgetTokens: 2_000_000, canWrite: true, taskScoped: true },
  implementer: { model: 'opus', effort: 'medium', maxTurns: 60, budgetTokens: 6_000_000, canWrite: true, taskScoped: true },
  'spec-reviewer': { model: 'opus', effort: 'medium', maxTurns: 25, budgetTokens: 1_500_000, canWrite: false, taskScoped: true },
  fixer: { model: 'opus', effort: 'medium', maxTurns: 30, budgetTokens: 2_000_000, canWrite: true, taskScoped: true },
  simplifier: { model: 'opus', effort: 'high', maxTurns: 40, budgetTokens: 3_000_000, canWrite: true, taskScoped: false },
  'code-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
  'security-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
  'test-analyst': { model: 'opus', effort: 'medium', maxTurns: 20, budgetTokens: 1_500_000, canWrite: false, taskScoped: false },
  designer: { model: 'opus', effort: 'high', maxTurns: 80, budgetTokens: 8_000_000, canWrite: true, taskScoped: true },
  'motion-designer': { model: 'opus', effort: 'high', maxTurns: 80, budgetTokens: 8_000_000, canWrite: true, taskScoped: true },
  'design-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
  'failure-hunter': { model: 'opus', effort: 'medium', maxTurns: 20, budgetTokens: 1_500_000, canWrite: false, taskScoped: false },
  // paper-review team (workflow paper-review.js): one unit = one co-author/referee comment
  'paper-editor': { model: 'opus', effort: 'high', maxTurns: 60, budgetTokens: 4_000_000, canWrite: true, taskScoped: true },
  'comment-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 2_000_000, canWrite: false, taskScoped: true },
  'citation-reviewer': { model: 'opus', effort: 'high', maxTurns: 40, budgetTokens: 3_000_000, canWrite: false, taskScoped: true },
  'readability-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 2_000_000, canWrite: false, taskScoped: true },
  'stats-reviewer': { model: 'opus', effort: 'high', maxTurns: 40, budgetTokens: 3_000_000, canWrite: false, taskScoped: true },
  'paper-review-manager': { model: 'opus', effort: 'high', maxTurns: 40, budgetTokens: 3_000_000, canWrite: true, taskScoped: true },
}
