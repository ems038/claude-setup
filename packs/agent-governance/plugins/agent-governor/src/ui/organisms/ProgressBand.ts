import { Bar } from '../atoms/Bar.ts'
import type { Kit } from '../kit.ts'
import { progress, type TaskList } from '../../models/tasks.ts'

export type BandRow = { subject: string; ratio: number | undefined; step: string | undefined }
export type BandModel = { title: string; done: number; total: number; pct: number; current: string; rows: BandRow[]; more: number }
const MAX_ROWS = 5
export function bandModel(list: TaskList, title: string | null): BandModel | null {
  const p = progress(list)
  if (!p.total) return null
  const running = list.items.filter((t) => t.status === 'in_progress')
  const rows = running.slice(0, MAX_ROWS).map((t) => ({ subject: t.active ?? t.subject, ratio: t.ratio, step: t.step }))
  return { title: title ?? (p.current || 'Tasks'), done: p.done, total: p.total, pct: Math.round((p.done / p.total) * 100), current: p.current, rows, more: Math.max(0, running.length - MAX_ROWS) }
}
export function ProgressBand(E: Kit, m: BandModel, columns: number) {
  const header = E.Box({ gap: 1, children: [
    E.Text({ color: '#a371f7', children: '●' }), E.Text({ bold: true, children: m.title }), E.Text({ color: '#a371f7', children: `Tasks ${m.done}/${m.total}` }),
    Bar(E, m.done / m.total, Math.max(10, Math.min(30, columns - m.title.length - 24)), '#a371f7'), E.Text({ dimColor: true, children: `${m.pct}%` }),
    ...(m.current && !m.rows.length ? [E.Text({ dimColor: true, children: `· ${m.current}` })] : []),
  ] })
  if (!m.rows.length) return header
  const width = Math.max(8, Math.min(20, columns - 40))
  const rows = m.rows.map((r) => E.Box({ gap: 1, children: [
    E.Text({ color: '#a371f7', children: '  ◐' }),
    r.ratio === undefined ? E.Text({ dimColor: true, children: '·'.repeat(width) }) : Bar(E, r.ratio, width, '#a371f7'),
    E.Text({ dimColor: true, children: r.step ?? '' }),
    E.Text({ children: r.subject.slice(0, Math.max(10, columns - width - 16)) }),
  ] }))
  const more = m.more ? [E.Text({ dimColor: true, children: `  +${m.more} more in progress` })] : []
  return E.Box({ flexDirection: 'column', children: [header, ...rows, ...more] })
}
