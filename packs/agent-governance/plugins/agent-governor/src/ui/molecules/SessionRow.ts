import { Chip } from '../atoms/Chip.ts'
import { LEVEL_COLOR } from '../atoms/colors.ts'
import type { Kit } from '../kit.ts'

export type SessionCard = { name: string; state: string; round: string; points: string; level: 'ok' | 'warn' | 'alert'; status: string }
const STATUS_COLOR: Record<string, string> = { running: 'green', paused: 'yellow', done: 'cyan', merged: 'blue', failed: 'red', lost: 'red' }

// One agent session: name and status chip, then state · round and story points.
export const SessionRow = (E: Kit, s: SessionCard) => E.Box({ key: `session-${s.name}`, flexDirection: 'column', marginBottom: 1, children: [
  E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: s.name }), Chip(E, s.status, STATUS_COLOR[s.status] ?? 'gray')] }),
  E.Box({ justifyContent: 'space-between', children: [E.Text({ dimColor: true, children: `${s.state} · round ${s.round}` }), E.Text({ color: LEVEL_COLOR[s.level], children: s.points })] }),
] })
