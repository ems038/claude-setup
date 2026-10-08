import { Bar } from '../atoms/Bar.ts'
import { LEVEL_COLOR, TOUCH_COLOR } from '../atoms/colors.ts'
import { Sprite } from '../atoms/Sprite.ts'
import type { Kit, Surface } from '../kit.ts'
import type { AgentsModel } from '../../models/agents.ts'
import type { FilesModel } from '../../models/files.ts'
import type { BandModel } from './ProgressBand.ts'

// Always-on right pane: three compact sections (agents, progress, files).
export function OverviewPane(E: Kit, a: AgentsModel, band: BandModel | null, f: FilesModel, columns: number, surface: Surface) {
  const head = (t: string, right: string) => E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, dimColor: true, children: t }), E.Text({ dimColor: true, children: right })] })
  const w = Math.max(8, Math.min(24, columns - 30))
  const agents = a.running.length
    ? a.running.map((c) => E.Box({ key: c.name, gap: 1, children: [Sprite(E, c.role, surface, `ov-${c.name}`), E.Box({ flexDirection: 'column', flexGrow: 1, children: [
        E.Text({ children: [E.Text({ bold: true, children: c.name }), E.Text({ dimColor: true, children: ` ${c.status}` })] }),
        E.Text({ children: [E.Text({ color: LEVEL_COLOR[c.level], children: c.points }), E.Text({ dimColor: true, children: ` · ${c.tokens}` })] }),
        Bar(E, c.ratio, w, c.weightColor)] })] }))
    : [E.Text({ dimColor: true, children: 'no agent running' })]
  const progress = band
    ? [E.Text({ children: [E.Text({ bold: true, children: band.title }), E.Text({ dimColor: true, children: `  ${band.done}/${band.total} · ${band.pct}%` })] }), Bar(E, band.done / band.total, w + 8, '#a371f7'),
       ...(band.current ? [E.Text({ dimColor: true, children: `▸ ${band.current}` })] : [])]
    : a.planned.length || a.finished.length
      ? [E.Text({ children: `${a.title}: ${a.finished.length} done · ${a.running.length} running · ${a.planned.length} planned` })]
      : [E.Text({ dimColor: true, children: 'no task list' })]
  const now = f.current ? `${f.current.verb} ${f.current.file}` : 'idle'
  return E.Box({ flexDirection: 'column', gap: 1, children: [
    E.Box({ flexDirection: 'column', children: [head('AGENTS', `${a.cards.tokens} · ${a.cards.cost}`), ...agents] }),
    E.Box({ flexDirection: 'column', children: [head('PROGRESS', a.cards.points !== '—' ? `SP ${a.cards.points}` : ''), ...progress] }),
    E.Box({ flexDirection: 'column', children: [head('FILES', f.branch),
      E.Text({ color: TOUCH_COLOR.read, children: `● ${now}` }),
      E.Text({ dimColor: true, children: `${f.touched.length} touched · ${f.gitSummary}` })] }),
  ] })
}
