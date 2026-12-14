import { ROSTER } from './roster.ts'

// Same shape as BoardRow in packs/agent-governance/bin/agent-board.ts (the plugin ships alone and cannot import it).
// `error` marks the one row that stands in for unreadable `agent-board --json` output.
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
  status: 'failed', branch: '', lastReport: null, interventions: 0, error: `agent-board --json: ${why.split('\n')[0].slice(0, 120)}`,
})

/** The agent sessions of this project from `agent-board --json`; unreadable output gives one error row and no sessions. */
export async function loadSessions(run: (cmd: string[]) => Promise<string>): Promise<BoardRow[]> {
  let out: string
  try { out = await run(BOARD) } catch (err) { return [errorRow(err instanceof Error ? err.message : String(err))] }
  try {
    const rows: unknown = JSON.parse(out)
    return Array.isArray(rows) && rows.every(isRow) ? rows : [errorRow('unexpected output')]
  } catch { return [errorRow('output is not JSON')] }
}

/** Roster roles run as their own sessions, never as in-process subagents; built-ins (Explore, …) pass. */
export function spawnDeny(subagentType: string): string | null {
  return Object.hasOwn(ROSTER, subagentType)
    ? `Roster role "${subagentType}" runs as its own agent session: run \`agent-spawn ${subagentType} <task>\` instead.`
    : null
}
