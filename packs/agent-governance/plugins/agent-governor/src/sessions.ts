import { ROSTER } from './roster.ts'

// Same shape as BoardRow in packs/agent-governance/bin/agent-board.ts (the plugin ships alone and cannot import it).
// `error` marks the one row added when an `agent-board --json` read fails (the rows before it are the last good read).
export type BoardRow = {
  name: string; role: string; task: string; sessionId: string; state: string; waitingFor: string | null; round: number
  spSpent: number | null; spTotal: number; status: 'running' | 'paused' | 'done' | 'merged' | 'failed' | 'lost'; branch: string
  lastReport: string | null; interventions: number; error?: string
}

export const MAX_ROUNDS = 3
const BOARD = ['agent-board', '--json']

const isRow = (r: unknown): r is BoardRow => {
  const x = r as Record<string, unknown> | null
  return !!x && typeof x === 'object' && typeof x.name === 'string' && typeof x.state === 'string' && typeof x.status === 'string'
    && typeof x.round === 'number' && typeof x.spTotal === 'number' && (x.spSpent === null || typeof x.spSpent === 'number')
}

const errorRow = (why: string): BoardRow => ({
  name: 'agent-board', role: '', task: '', sessionId: '', state: '-', waitingFor: null, round: 0, spSpent: null, spTotal: 0,
  status: 'failed', branch: '', lastReport: null, interventions: 0, error: `agent-board stale: ${why.split('\n')[0].slice(0, 120)}`,
})

/** The agent sessions of this project from `agent-board --json`. A failed read keeps the last good rows (`last`)
 * and adds one error row, so a slow or broken poll does not blank the board. */
export async function loadSessions(run: (cmd: string[]) => Promise<string>, last: BoardRow[] | null = null): Promise<BoardRow[]> {
  const stale = (why: string) => [...(last ?? []).filter((r) => !r.error), errorRow(why)]
  let out: string
  try { out = await run(BOARD) } catch (err) { return stale(err instanceof Error ? err.message : String(err)) }
  try {
    const rows: unknown = JSON.parse(out)
    return Array.isArray(rows) && rows.every(isRow) ? rows : stale('unexpected output')
  } catch { return stale('output is not JSON') }
}

// The paper-review team runs in-process inside workflows/paper-review.js until it moves to sessions.
const IN_PROCESS = new Set(['paper-editor', 'paper-review-manager', 'comment-reviewer', 'citation-reviewer', 'readability-reviewer', 'stats-reviewer'])

/** Dev roster roles run as their own sessions, never as in-process subagents; built-ins (Explore, …) and the
 * paper-review team pass. A plugin prefix or another case names the same role (`superpowers:Code-Reviewer`). */
export function spawnDeny(subagentType: string): string | null {
  const role = (subagentType.split(':').pop() ?? '').trim().toLowerCase()
  return Object.hasOwn(ROSTER, role) && !IN_PROCESS.has(role)
    ? `Roster role "${role}" runs as its own agent session: run \`agent-spawn ${role} <task>\` instead.`
    : null
}
