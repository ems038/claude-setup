import type { Counts, Row as RowData } from '../model.ts'
import { Legend } from './Legend.ts'
import { clean, DELETED, DIRTY, fit, type Kit, MARK_COLOR, Row } from './Row.ts'

// error: the last failed call (`git status failed: …`); loading: before the first refresh; focus: the row to focus.
export type TreeView = {
  branch: string; isRepo: boolean; project: string; counts: Counts; rows: RowData[]; more: number; filter: string; changedOnly: boolean; width: number
  error?: string; loading?: boolean; focus?: string
}
export type TreeActions = { press(row: RowData): void; find(text: string): void; toggleChanged(): void; collapse(): void }

const ORDER = ['read', 'edited', 'created', 'committed'] as const
const SEP = ' · '
const BRANCH_MIN = 12
type Part = { text: string; n: number; color?: string; dimColor?: boolean }
const partsWidth = (parts: Part[]) => parts.reduce((n, p) => n + p.text.length, 0) + SEP.length * Math.max(0, parts.length - 1)

// The counts that fit one line beside at least BRANCH_MIN columns of branch, as legendItems fits the legend:
// `changed` goes first (n -1), then the smallest count, the rightmost of a tie.
export function headerParts(v: TreeView): Part[] {
  const parts: Part[] = ORDER.filter((m) => v.counts[m]).map((m) => ({ text: `${v.counts[m]} ${m}`, n: v.counts[m], color: MARK_COLOR[m] }))
  if (v.isRepo && v.counts.changed) parts.push({ text: `${v.counts.changed} changed`, n: -1, color: DIRTY })
  if (!parts.length) parts.push({ text: 'nothing touched yet', n: 0, dimColor: true })
  while (parts.length && partsWidth(parts) + 1 + BRANCH_MIN > v.width) parts.splice(parts.reduce((min, p, i) => (p.n <= parts[min].n ? i : min), 0), 1)
  return parts
}

function Header(E: Kit, v: TreeView) {
  const parts = headerParts(v)
  const left = v.isRepo ? `⎇ ${v.branch || 'no branch'}` : `${v.project} · no git`
  return E.Box({ justifyContent: 'space-between', children: [
    E.Text({ bold: true, children: fit(left, Math.max(1, v.width - partsWidth(parts) - 1)) }),
    E.Box({ children: parts.flatMap((p, i) => [
      ...(i ? [E.Text({ dimColor: true, children: SEP })] : []),
      E.Text({ ...(p.color && { color: p.color }), ...(p.dimColor && { dimColor: true }), children: p.text }),
    ]) }),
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
    ...(v.error ? [E.Text({ color: DELETED, children: fit(`! ${v.error}`, v.width) })] : []),
    ...(v.loading ? [E.Text({ dimColor: true, children: 'Loading…' })] : []),
    ...v.rows.map((r) => Row(E, r, v.width, v.isRepo, () => a.press(r), r.path === v.focus)),
    ...(v.rows.length || v.loading ? [] : [E.Text({ dimColor: true, children: emptyText(v) })]),
    ...(v.more ? [E.Text({ dimColor: true, children: `… ${v.more} more, type to filter` })] : []),
  ] })
}
