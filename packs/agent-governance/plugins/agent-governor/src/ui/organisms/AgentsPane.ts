import { StatCard } from '../atoms/StatCard.ts'
import type { Kit, Surface } from '../kit.ts'
import { AgentRow } from '../molecules/AgentRow.ts'
import { SessionRow } from '../molecules/SessionRow.ts'
import type { AgentsModel } from '../../models/agents.ts'

// Agent sessions first (from agent-board); Running/Finished are the manager's in-process helpers.
export function AgentsPane(E: Kit, m: AgentsModel, columns: number, surface: Surface, dashboardUrl: string) {
  const sec = (label: string, n: number) => E.Text({ dimColor: true, children: `${label} · ${n}` })
  return E.Box({ flexDirection: 'column', children: [
    E.Text({ bold: true, children: m.title }),
    E.Box({ gap: 1, children: [StatCard(E, 'Cost', m.cards.cost), StatCard(E, 'Tokens', m.cards.tokens), StatCard(E, 'Time', m.cards.time), StatCard(E, 'SP', m.cards.points)] }),
    sec('Sessions', m.sessions.length), ...m.sessions.map((s) => SessionRow(E, s)),
    ...(m.error ? [E.Text({ color: 'red', children: `! ${m.error}` })] : []),
    sec('Running', m.running.length), ...m.running.map((a) => AgentRow(E, a, columns, surface)),
    sec('Finished', m.finished.length), ...m.finished.map((a) => AgentRow(E, a, columns, surface)),
    sec('Planned', m.planned.length),
    ...m.planned.map((p) => E.Box({ key: `planned-${p.label}`, flexDirection: 'column', marginBottom: 1, children: [
      E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: p.label }), E.Text({ dimColor: true, children: `${p.points} ◷` })] }),
      E.Text({ children: [E.Text({ color: p.weightColor, children: p.weight }), E.Text({ dimColor: true, children: ` ${p.model} · ${p.effort} · ${p.after}` })] }),
    ] })),
    ...m.incidents.map((i) => E.Text({ color: 'yellow', children: `! ${i}` })),
    E.Link({ href: dashboardUrl, label: 'agents-observe dashboard' }),
  ] })
}
