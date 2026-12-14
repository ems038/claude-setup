import type { RoleSpec } from './roster.ts'
import { normalizeCommand } from './guards.ts'
import { costOf } from './cost.ts'
import { emptyTasks, taskReducer, type TaskList } from './models/tasks.ts'

export type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }
export type AgentStats = {
  id: string; role: string; task: string; title: string; model: string; effort: string
  state: 'running' | 'paused' | 'stopped' | 'done'
  turns: number; tokens: number; context: number; cost: number
  filesWritten: string[]; lastCalls: string[]; cmdCounts: Record<string, number>; lastWriteTurn: number; lastAnswer: string
  fired: string[]; startedAt: number; endedAt: number | null; lastSeen: number; tasks: TaskList
}
export const DEFAULT_SPEC: RoleSpec = { model: 'opus', effort: 'medium', budgetTokens: 6_000_000, canWrite: true, taskScoped: true }

export class Ledger {
  agents = new Map<string, AgentStats>()
  phaseTokens = 0
  private perTask = new Map<string, number>()
  constructor(private now: () => number = () => Date.now()) {}

  taskTokens(task: string): number { return this.perTask.get(task) ?? 0 }

  register(id: string, role: string, task: string, model: string, spec: RoleSpec | undefined, title = ''): AgentStats {
    const s = spec ?? DEFAULT_SPEC
    const a: AgentStats = { id, role, task, title, model, effort: s.effort, state: 'running', turns: 0, tokens: 0, context: 0, cost: 0,
      filesWritten: [], lastCalls: [], cmdCounts: {}, lastWriteTurn: 0, lastAnswer: '', fired: [], startedAt: this.now(), endedAt: null, lastSeen: this.now(), tasks: emptyTasks() }
    this.agents.set(id, a)
    return a
  }
  ensure(id: string): AgentStats { return this.agents.get(id) ?? this.register(id, 'workflow', '-', '?', undefined) }

  recordStep(id: string, usage: (Usage & { model?: string }) | null, answer: string): AgentStats {
    const s = this.ensure(id)
    s.lastSeen = this.now()
    s.turns += 1
    if (answer) s.lastAnswer = answer
    if (usage) {
      const ctx = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
      // Story points follow spend: a cache read counts at 10 %, like CACHE_READ_WEIGHT in bin/lib/meter.ts.
      const total = usage.input_tokens + usage.cache_creation_input_tokens + usage.output_tokens + 0.1 * usage.cache_read_input_tokens
      s.tokens += total; s.context = ctx; s.cost += costOf(usage.model ?? s.model, usage)
      this.phaseTokens += total
      this.perTask.set(s.task, this.taskTokens(s.task) + total)
    }
    return s
  }
  recordCall(id: string, summary: string, cmd?: string, file?: string): AgentStats {
    const s = this.ensure(id)
    s.lastSeen = this.now()
    s.lastCalls = [...s.lastCalls, summary].slice(-10)
    if (cmd) { const k = normalizeCommand(cmd); s.cmdCounts[k] = (s.cmdCounts[k] ?? 0) + 1 }
    if (file) { if (!s.filesWritten.includes(file)) s.filesWritten.push(file); s.lastWriteTurn = s.turns }
    return s
  }
  recordTask(id: string, tool: string, input: Record<string, unknown>): void { const s = this.ensure(id); s.tasks = taskReducer(s.tasks, tool, input) }
  finish(id: string, status: 'done' | 'stopped'): void { const s = this.agents.get(id); if (s && s.endedAt === null) { s.state = status; s.endedAt = this.now() } }
  /**
   * Ends every running agent the harness no longer knows (`live` = the ids it lists) that has also been silent
   * for `idleMs`. Both conditions: a just-spawned agent may not be listed yet, and a listed one is alive however
   * quiet. A paused agent waits for Matej and is left alone.
   */
  sweep(live: ReadonlySet<string>, idleMs: number): void {
    for (const s of this.agents.values()) {
      if (s.state === 'running' && !live.has(s.id) && this.now() - s.lastSeen >= idleMs) { s.state = 'done'; s.endedAt = s.lastSeen }
    }
  }
  list(): AgentStats[] { return [...this.agents.values()] }
}
