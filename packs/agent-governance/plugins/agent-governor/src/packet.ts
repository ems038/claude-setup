import type { AgentStats } from './ledger.ts'
import type { Trigger } from './watchdog.ts'

export const PACKET_MAX = 12_000
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

export function buildPacket(s: AgentStats, t: Trigger, brief: { goal: string; allowed: string[] | null; points: number; spent: number }): string {
  const p = {
    agent: `${s.role}·${s.task}`, trigger: t,
    brief: { goal: clip(brief.goal, 1500), allowed_paths: brief.allowed, story_points: brief.points, points_spent: brief.spent },
    metrics: { turns: s.turns, max_turns: s.maxTurns, tokens: s.tokens, context: s.context, files_written: s.filesWritten.slice(-20), turns_since_write: s.turns - s.lastWriteTurn },
    last_tool_calls: s.lastCalls.slice(-10).map((c) => clip(c, 160)),
    last_message_excerpt: clip(s.lastAnswer, 2000),
  }
  let text = JSON.stringify(p)
  if (text.length > PACKET_MAX) { p.last_message_excerpt = clip(s.lastAnswer, 500); p.brief.goal = clip(brief.goal, 500); text = JSON.stringify(p) }
  return text.slice(0, PACKET_MAX)
}
