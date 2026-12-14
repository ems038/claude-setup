import { DIRTY, type Kit, MARK_COLOR } from './Row.ts'

// `gap`: spaces before the item; one between Claude's marks, two before each git letter.
type Item = { symbol: string; label: string; gap: number; color?: string; dimColor?: boolean }
const MARKS: Item[] = (['read', 'edited', 'created', 'committed'] as const).map((m) => ({ symbol: '●', label: m, gap: 1, color: MARK_COLOR[m] }))
const GIT: Item[] = [{ symbol: 'M', label: 'changed', gap: 2, color: DIRTY }, { symbol: '?', label: 'untracked', gap: 2, dimColor: true }]

// Items that fit one line of `width` columns; width counts the gap before every item but the first.
export function legendItems(width: number, git: boolean): (Item & { width: number })[] {
  const out: (Item & { width: number })[] = []
  let used = 0
  for (const it of git ? [...MARKS, ...GIT] : MARKS) {
    const w = (out.length ? it.gap : 0) + it.symbol.length + 1 + it.label.length
    if (used + w > width) break
    used += w
    out.push({ ...it, width: w })
  }
  return out
}

export const Legend = (E: Kit, width: number, git: boolean) => E.Box({ children: legendItems(width, git).flatMap((it, i) => [
  E.Text({ ...(it.color && { color: it.color }), ...(it.dimColor && { dimColor: true }), children: `${i ? ' '.repeat(it.gap) : ''}${it.symbol}` }),
  E.Text({ dimColor: true, children: ` ${it.label}` }),
]) })
