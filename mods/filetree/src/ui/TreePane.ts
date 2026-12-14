import type { Counts, Row as RowData } from '../model.ts'
import { Legend } from './Legend.ts'
import { clean, fit, type Kit, MARK_COLOR, Row } from './Row.ts'

export type TreeView = { branch: string; isRepo: boolean; project: string; counts: Counts; rows: RowData[]; more: number; filter: string; changedOnly: boolean; width: number }
export type TreeActions = { press(row: RowData): void; find(text: string): void; toggleChanged(): void; collapse(): void }

const ORDER = ['read', 'edited', 'created', 'committed'] as const

function Header(E: Kit, v: TreeView) {
  const parts: { text: string; color?: string; dimColor?: boolean }[] = ORDER.filter((m) => v.counts[m]).map((m) => ({ text: `${v.counts[m]} ${m}`, color: MARK_COLOR[m] }))
  if (v.isRepo && v.counts.changed) parts.push({ text: `${v.counts.changed} changed`, dimColor: true })
  if (!parts.length) parts.push({ text: 'nothing touched yet', dimColor: true })
  const rightWidth = parts.reduce((n, p) => n + p.text.length, 0) + parts.length - 1
  const left = v.isRepo ? `⎇ ${v.branch || 'no branch'}` : `${v.project} · no git`
  return E.Box({ justifyContent: 'space-between', children: [
    E.Text({ bold: true, children: fit(left, Math.max(1, v.width - rightWidth - 1)) }),
    E.Box({ gap: 1, children: parts.map((p) => E.Text({ ...(p.color && { color: p.color }), ...(p.dimColor && { dimColor: true }), children: p.text })) }),
  ] })
}

function emptyText(v: TreeView): string {
  if (v.filter) return `No file matches “${clean(v.filter)}”`
  if (v.changedOnly) return 'Nothing changed yet'
  return 'No files'
}

export function TreePane(E: Kit, v: TreeView, a: TreeActions) {
  return E.Box({ flexDirection: 'column', children: [
    Header(E, v),
    Legend(E, v.width, v.isRepo),
    E.Box({ gap: 1, children: [
      // The engine draws an Input only with key + onSubmit; onInput filters while typing.
      E.Input({ key: 'find', placeholder: 'Find a file', value: v.filter, onInput: (t: string) => a.find(t), onSubmit: (t: string) => a.find(t) }),
      E.Button({ key: 'changed', label: v.changedOnly ? 'All files' : 'Changed only', onPress: a.toggleChanged }),
      E.Button({ key: 'collapse', label: 'Collapse', onPress: a.collapse }),
    ] }),
    ...v.rows.map((r) => Row(E, r, v.width, v.isRepo, () => a.press(r))),
    ...(v.rows.length ? [] : [E.Text({ dimColor: true, children: emptyText(v) })]),
    ...(v.more ? [E.Text({ dimColor: true, children: `… ${v.more} more, type to filter` })] : []),
  ] })
}
