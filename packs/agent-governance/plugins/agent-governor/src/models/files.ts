import type { FileRowData } from '../ui/molecules/FileRow.ts'

export type Touch = 'read' | 'edited'
type Entry = { name: string; kind: 'file' | 'dir' | 'other'; size: number }
export type FilesState = {
  touched: Map<string, Touch>; current: { verb: 'reading' | 'editing'; path: string } | null; dir: string; expanded: Set<string>
  showSizes: boolean; showHidden: boolean; filter: string; listing: Map<string, Entry[]>; git: { branch: string; dirty: Set<string> }
}
export const emptyFiles = (): FilesState => ({ touched: new Map(), current: null, dir: '', expanded: new Set(), showSizes: false, showHidden: false, filter: '', listing: new Map(), git: { branch: '', dirty: new Set() } })

export function touch(st: FilesState, tool: string, path: string): void {
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(tool)) { st.touched.set(path, 'edited'); st.current = { verb: 'editing', path } }
  else if (tool === 'Read') { if (st.touched.get(path) !== 'edited') st.touched.set(path, 'read'); st.current = { verb: 'reading', path } }
}
export function parseGitStatus(porcelain: string): { branch: string; dirty: Set<string> } {
  const lines = porcelain.split('\n').filter(Boolean)
  const head = lines[0]?.startsWith('## ') ? (lines.shift() as string) : ''
  return { branch: head.slice(3).split('...')[0].trim(), dirty: new Set(lines.map((l) => l.slice(3).trim())) }
}
export const fmtSize = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`)
const split = (p: string) => { const i = p.lastIndexOf('/'); return i < 0 ? { dir: '', name: p } : { dir: p.slice(0, i), name: p.slice(i + 1) } }

export type FilesModel = { project: string; current: { verb: string; file: string; dir: string } | null; branch: string; gitSummary: string; filter: string; touched: FileRowData[]; rows: FileRowData[] }

export function filesModel(st: FilesState, project: string): FilesModel {
  const touched = [...st.touched].map(([path, t]) => ({ ...split(path), kind: 'file' as const, touched: t, uncommitted: st.git.dirty.has(path), depth: 0 }))
  const rows: FileRowData[] = []
  const walk = (dir: string, depth: number) => {
    for (const e of st.listing.get(dir) ?? []) {
      if (!st.showHidden && e.name.startsWith('.')) continue
      const path = dir ? `${dir}/${e.name}` : e.name
      if (!st.filter || e.name.toLowerCase().includes(st.filter.toLowerCase())) {
        rows.push({ name: e.name, dir, kind: e.kind, depth, expanded: st.expanded.has(path), size: st.showSizes && e.kind === 'file' ? fmtSize(e.size) : undefined, touched: st.touched.get(path), uncommitted: st.git.dirty.has(path) })
      }
      if (e.kind === 'dir' && st.expanded.has(path)) walk(path, depth + 1)
    }
  }
  walk(st.dir, 0)
  const cur = st.current ? split(st.current.path) : null
  const n = st.git.dirty.size
  return { project, current: st.current && cur ? { verb: st.current.verb, file: cur.name, dir: cur.dir } : null, branch: st.git.branch || '—',
    gitSummary: n ? `${n} file${n === 1 ? '' : 's'} not committed` : 'clean, nothing changed', filter: st.filter, touched, rows }
}
