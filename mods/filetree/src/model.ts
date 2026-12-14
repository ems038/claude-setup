// Pure model: the file tree, what Claude did to each file this session, folder rollup, filter, rows.
import type { GitCode } from './git.ts'

export type Mark = 'read' | 'edited' | 'created' | 'committed'
export type Row = { path: string; name: string; depth: number; kind: 'dir' | 'file'; open?: boolean; mark?: Mark; git?: GitCode }
type Dir = { dirs: string[]; files: string[] }
export type State = {
  root: string; isRepo: boolean; branch: string
  files: Set<string>; dirs: Set<string>; tree: Map<string, Dir>
  marks: Map<string, Mark>; committed: Set<string>; git: Map<string, GitCode>; open: Set<string>
}

export const emptyState = (): State => ({
  root: '', isRepo: false, branch: '', files: new Set(), dirs: new Set(), tree: new Map([['', { dirs: [], files: [] }]]),
  marks: new Map(), committed: new Set(), git: new Map(), open: new Set(),
})

const RANK: Record<Mark, number> = { read: 1, edited: 2, created: 3, committed: 4 }
const READS = new Set(['Read', 'NotebookRead'])
const EDITS = new Set(['Edit', 'MultiEdit', 'NotebookEdit'])
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const parent = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf('/')))
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

function rebuild(st: State): void {
  const tmp = new Map<string, { dirs: Set<string>; files: string[] }>()
  const dir = (p: string): { dirs: Set<string>; files: string[] } => {
    let d = tmp.get(p)
    if (!d) { d = { dirs: new Set(), files: [] }; tmp.set(p, d); if (p) dir(parent(p)).dirs.add(base(p)) }
    return d
  }
  dir('')
  for (const d of st.dirs) dir(d)
  for (const f of st.files) dir(parent(f)).files.push(base(f))
  st.tree = new Map([...tmp].map(([k, v]) => [k, { dirs: [...v.dirs].sort(collator.compare), files: v.files.sort(collator.compare) }]))
}

export function setFiles(st: State, paths: Iterable<string>): void { st.files = new Set(paths); rebuild(st) }

// Plain (non-git) listing of one folder.
export function addListing(st: State, dir: string, entries: { name: string; kind: string }[]): void {
  for (const e of entries) {
    if (e.kind === 'dir') st.dirs.add(join(dir, e.name))
    else if (e.kind === 'file') st.files.add(join(dir, e.name))
  }
  rebuild(st)
}

function markFor(tool: string, existedBefore: boolean): Mark | null {
  if (READS.has(tool)) return 'read'
  if (EDITS.has(tool)) return 'edited'
  if (tool === 'Write') return existedBefore ? 'edited' : 'created'
  return null
}

export function markTool(st: State, tool: string, path: string, existedBefore: boolean): void {
  const m = markFor(tool, existedBefore)
  if (!m) return
  const cur = st.marks.get(path)
  if (!cur || RANK[m] > RANK[cur]) st.marks.set(path, m)
  if (m !== 'read' && !st.files.has(path)) { st.files.add(path); rebuild(st) }
}

export const markOf = (st: State, path: string): Mark | undefined => (st.committed.has(path) ? 'committed' : st.marks.get(path))

// Strongest mark below each folder. Stops climbing at an ancestor that already holds as strong a mark.
function rollup(st: State): Map<string, Mark> {
  const best = new Map<string, Mark>()
  const lift = (path: string, m: Mark) => {
    for (let d = parent(path); ; d = parent(d)) {
      const cur = best.get(d)
      if (cur && RANK[cur] >= RANK[m]) return
      best.set(d, m)
      if (!d) return
    }
  }
  for (const [p, m] of st.marks) lift(p, markOf(st, p) ?? m)
  for (const p of st.committed) lift(p, 'committed')
  return best
}

export function buildRows(st: State, opts: { filter?: string; changedOnly?: boolean } = {}): Row[] {
  const f = (opts.filter ?? '').trim().toLowerCase()
  const up = rollup(st)
  // Filtering walks every file once; otherwise only open folders are visited.
  let keep: Set<string> | null = null
  let keepDirs: Set<string> | null = null
  if (f || opts.changedOnly) {
    keep = new Set()
    keepDirs = new Set()
    for (const p of st.files) {
      if (f && !base(p).toLowerCase().includes(f)) continue
      if (opts.changedOnly && !markOf(st, p) && !st.git.has(p)) continue
      keep.add(p)
      for (let d = parent(p); d && !keepDirs.has(d); d = parent(d)) keepDirs.add(d)
    }
  }
  const rows: Row[] = []
  const walk = (dir: string, depth: number) => {
    const node = st.tree.get(dir)
    if (!node) return
    for (const name of node.dirs) {
      const path = join(dir, name)
      if (keepDirs && !keepDirs.has(path)) continue
      const open = keepDirs ? true : st.open.has(path)
      const mark = up.get(path)
      rows.push({ path, name, depth, kind: 'dir', open, ...(mark && { mark }) })
      if (open) walk(path, depth + 1)
    }
    for (const name of node.files) {
      const path = join(dir, name)
      if (keep && !keep.has(path)) continue
      const mark = markOf(st, path)
      const git = st.git.get(path)
      rows.push({ path, name, depth, kind: 'file', ...(mark && { mark }), ...(git && { git }) })
    }
  }
  walk('', 0)
  return rows
}

export const capRows = (rows: Row[], cap = 400) => ({ rows: rows.slice(0, cap), more: Math.max(0, rows.length - cap) })

export function counts(st: State) {
  const c = { read: 0, edited: 0, created: 0, committed: 0, changed: st.git.size }
  for (const p of new Set([...st.marks.keys(), ...st.committed])) c[markOf(st, p) as Mark] += 1
  return c
}
export type Counts = ReturnType<typeof counts>

export function toggle(st: State, path: string): void {
  if (st.open.has(path)) st.open.delete(path)
  else st.open.add(path)
}

// Repo-relative path of a tool's file_path, or null when it is outside the root.
export function relPath(root: string, p: string): string | null {
  if (!root) return null
  const parts: string[] = []
  for (const s of (p.startsWith('/') ? p : `${root}/${p}`).split('/')) {
    if (s === '..') parts.pop()
    else if (s && s !== '.') parts.push(s)
  }
  const abs = `/${parts.join('/')}`
  const r = root.replace(/\/+$/, '')
  return abs.startsWith(`${r}/`) ? abs.slice(r.length + 1) : null
}

// `.env*`, `*.pem`, `*.key`, `id_*`, `*credentials*`, `*.p12`, by file name.
export const isSecret = (path: string) => /^\.env|\.(pem|key|p12)$|^id_|credentials/i.test(base(path))

// Why a file must not be previewed, or null. `realRoot`/`real`: where the root and the file land with every
// symlink followed; unknown counts as outside. A link's target name is checked too (`notes` -> `.env`).
export function previewRefusal(path: string, realRoot?: string, real?: string): string | null {
  if (isSecret(path) || (real && isSecret(real))) return 'secret file, not previewed'
  if (!realRoot || !real?.startsWith(`${realRoot.replace(/\/+$/, '')}/`)) return 'outside the project, not previewed'
  return null
}

// The engine refuses control characters in a Code source: CRLF to LF, tabs to spaces, the rest to `?`.
const cleanSource = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '?')

// First lines of a file, under the 10,000-character limit of a Code element.
export function clipSource(text: string, maxLines = 200, maxChars = 10_000): { source: string; clipped: boolean } {
  const lines = cleanSource(text).split('\n')
  let source = lines.slice(0, maxLines).join('\n')
  let clipped = lines.length > maxLines
  if (source.length > maxChars) {
    const cut = source.lastIndexOf('\n', maxChars)
    source = source.slice(0, cut > 0 ? cut : maxChars)
    clipped = true
  }
  return { source, clipped }
}

// `Code` with format "diff" takes unified-diff hunks only, so git's headers go, and a cut keeps whole hunks
// (a cut hunk no longer matches its @@ line counts). Null when there is no hunk or none fits.
export function diffHunks(diff: string, maxChars = 10_000): { source: string; dropped: number } | null {
  const hunks: string[] = []
  let inHunk = false
  for (const line of cleanSource(diff).split('\n')) {
    if (line.startsWith('@@')) { hunks.push(line); inHunk = true } else if (line.startsWith('diff --git')) inHunk = false
    else if (inHunk && line && !line.startsWith('\\')) hunks[hunks.length - 1] += `\n${line}`
  }
  let source = ''
  let kept = 0
  for (const h of hunks) {
    const next = source ? `${source}\n${h}` : h
    if (next.length > maxChars) break
    source = next
    kept += 1
  }
  return kept ? { source, dropped: hunks.length - kept } : null
}
