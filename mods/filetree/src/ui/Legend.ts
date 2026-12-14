import { DELETED, DIRTY, type Kit, MARK_COLOR } from './Row.ts'

type Item = { symbol: string; label: string; color?: string; dimColor?: boolean }
const MARKS: Item[] = (['read', 'edited', 'created', 'committed'] as const).map((m) => ({ symbol: '●', label: m, color: MARK_COLOR[m] }))
const GIT: Item[] = [{ symbol: '●', label: 'changed', color: DIRTY }, { symbol: '?', label: 'untracked', dimColor: true }, { symbol: '−', label: 'deleted', color: DELETED }]

// Items that fit one line of `width` columns; width counts the two-space gap before every item but the first.
export function legendItems(width: number, git: boolean): (Item & { width: number })[] {
  const out: (Item & { width: number })[] = []
  let used = 0
  for (const it of git ? [...MARKS, ...GIT] : MARKS) {
    const w = (out.length ? 2 : 0) + it.symbol.length + 1 + it.label.length
    if (used + w > width) break
    used += w
    out.push({ ...it, width: w })
  }
  return out
}

export const Legend = (E: Kit, width: number, git: boolean) => E.Box({ children: legendItems(width, git).flatMap((it, i) => [
  E.Text({ ...(it.color && { color: it.color }), ...(it.dimColor && { dimColor: true }), children: `${i ? '  ' : ''}${it.symbol}` }),
  E.Text({ dimColor: true, children: ` ${it.label}` }),
]) })
