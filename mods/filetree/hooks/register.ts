import type { On } from 'claude-code'
import { diffArgv, logArgv, lsFilesArgv, parseLog, parseLsFiles, parseStatus, rootArgv, statusArgv } from '../src/git.ts'
import { addListing, buildRows, capRows, clipSource, counts, diffHunks, emptyState, markOf, markTool, relPath, setFiles, toggle } from '../src/model.ts'
import { type DiffData, DiffView } from '../src/ui/DiffView.ts'
import type { Kit } from '../src/ui/Row.ts'
import { TreePane } from '../src/ui/TreePane.ts'

type Api = Parameters<Parameters<On>[2]>[0]

const PANE = 'filetree'
const MARK_TOOLS = new Set(['Read', 'NotebookRead', 'Edit', 'MultiEdit', 'NotebookEdit', 'Write'])
const READ_TOOLS = new Set(['Read', 'NotebookRead'])
const REFRESH_MS = 3000
const GIT_TIMEOUT_MS = 8000

// Mods rule: `$` never crosses an import, so every API call stays in this file. State is memory only.
const st = emptyState()
const SINCE = new Date().toISOString() // the mod loads with the session: commits after this count as "committed"
const ui = { filter: '', changedOnly: false, diff: null as DiffData | null }
const listed = new Set<string>() // folders listed so far when the project is not a git repo
let rooted: Promise<void> | null = null
let opened = false
let stale = false
let refreshing = false
let lastRefresh = 0

function redraw($: Api): void {
  try { $.ui.invalidate('ui.render') } catch { /* no surface */ }
}

function ensureRoot($: Api): Promise<void> {
  rooted ??= (async () => {
    const cwd = await $.session.cwd()
    try {
      const r = await $.process.run(rootArgv(cwd), { timeoutMs: GIT_TIMEOUT_MS })
      const top = r.exitCode === 0 ? r.stdout.trim() : ''
      if (top) { st.root = top; st.isRepo = true; return }
    } catch { /* no git binary: plain listing */ }
    st.root = cwd
  })().catch((err) => { rooted = null; throw err })
  return rooted
}

async function listDir($: Api, dir: string): Promise<void> {
  const entries = await $.fs.list(dir || '.')
  addListing(st, dir, entries.filter((x) => x.name !== '.git'))
  listed.add(dir)
}

async function refresh($: Api): Promise<void> {
  if (refreshing) { stale = true; return }
  refreshing = true
  stale = false
  lastRefresh = Date.now()
  try {
    await ensureRoot($)
    if (st.isRepo) {
      const run = (argv: string[]) => $.process.run(argv, { timeoutMs: GIT_TIMEOUT_MS })
      const [ls, status, log] = await Promise.all([run(lsFilesArgv(st.root)), run(statusArgv(st.root)), run(logArgv(st.root, SINCE))])
      if (status.exitCode === 0) { const s = parseStatus(status.stdout); st.branch = s.branch; st.git = s.files }
      // Status paths join the listing so a staged deletion still shows its row.
      if (ls.exitCode === 0) setFiles(st, [...parseLsFiles(ls.stdout), ...st.git.keys()])
      if (log.exitCode === 0) st.committed = parseLog(log.stdout)
    } else {
      setFiles(st, [])
      st.dirs.clear()
      for (const dir of new Set(['', ...listed])) await listDir($, dir).catch(() => listed.delete(dir))
    }
  } catch { /* best effort: keep the last good state */ } finally { refreshing = false }
  redraw($)
}

// Never poll git faster than every REFRESH_MS; a request inside the window waits for the session tick.
function maybeRefresh($: Api): void {
  if (opened && stale && Date.now() - lastRefresh >= REFRESH_MS) void refresh($)
}

async function openDir($: Api, path: string): Promise<void> {
  toggle(st, path)
  if (!st.isRepo && st.open.has(path) && !listed.has(path)) await listDir($, path).catch(() => {})
  redraw($)
}

// Why a file shows its text instead of a diff.
function noDiffReason(changed: boolean, tracked: boolean): string {
  if (changed) return 'diff too large to show'
  if (tracked) return 'no changes against HEAD'
  return st.isRepo ? 'untracked' : ''
}

async function openFile($: Api, path: string): Promise<void> {
  const mark = markOf(st, path)
  const tracked = st.isRepo && st.git.get(path) !== '?'
  let d: DiffData | null = null
  let changed = false
  try {
    if (tracked) {
      const r = await $.process.run(diffArgv(st.root, path), { timeoutMs: GIT_TIMEOUT_MS })
      changed = r.exitCode === 0 && r.stdout.trim() !== ''
      const h = changed ? diffHunks(r.stdout) : null // null: binary, mode-only, or one hunk over the limit
      if (h) d = { path, source: h.source, format: 'diff', mark, ...(h.dropped > 0 && { note: `${h.dropped} more hunk${h.dropped === 1 ? '' : 's'} not shown` }) }
    }
    if (!d) {
      const text = await $.fs.read(`${st.root}/${path}`)
      const c = clipSource(text)
      const notes = [noDiffReason(changed, tracked), c.clipped ? 'first 200 lines' : '', text ? '' : 'empty file']
      d = text.includes('\0') ? { path, source: '', mark, note: 'binary file' } : { path, source: c.source, mark, note: notes.filter(Boolean).join(' · ') }
    }
  } catch {
    d = { path, source: '', mark, note: 'cannot read this file (missing, too large or not allowed)' }
  }
  ui.diff = d
  redraw($)
}

function failOpen($: { ui: { status: (t?: string) => void } }, e: unknown, next: (e: never) => unknown) {
  try { $.ui.status('filetree: a hook failed, file marks may be incomplete') } catch { /* no surface */ }
  return next(e as never)
}

export function register(on: On): void {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'files', description: 'Open the file tree: what Claude read, edited, created and committed', immediate: true })
    $.clock.every(REFRESH_MS, () => maybeRefresh($))
    return next(e)
  }).catch(failOpen)

  on('command.run', async ($, e, next) => {
    if (e.command !== 'files') return next(e)
    ui.diff = null
    const placed = await $.ui.open({ id: PANE, title: 'Files', focus: true })
    stale = true
    maybeRefresh($)
    if (placed && placed.isPlaced === false) return { text: 'filetree: the Files pane is waiting for room; widen the terminal or close a pane.' }
    return {}
  }).catch(failOpen)

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    const fp = input.file_path ?? input.notebook_path
    const marks = MARK_TOOLS.has(e.tool) && typeof fp === 'string'
    if (!marks && e.tool !== 'Bash') return next(e)
    let path: string | null = null
    let existed = true
    if (marks) {
      try { await ensureRoot($); path = relPath(st.root, fp as string) } catch { path = null }
      // `created` needs the state before the call: check before next.
      if (path && e.tool === 'Write') existed = await $.fs.exists(fp as string).catch(() => true)
    }
    const res = await next(e)
    // Nothing below may throw: failOpen would call next again, which retries the tool.
    try {
      if (res && typeof res === 'object' && 'deny' in res) return res
      if (path) { markTool(st, e.tool, path, existed); redraw($) }
      if (!READ_TOOLS.has(e.tool)) { stale = true; maybeRefresh($) }
    } catch { /* keep the tool result */ }
    return res
  }).catch(failOpen)

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (!opened) { opened = true; await refresh($) }
    const E = $.ui.resolve(e) as never as Kit
    const width = e.props.bodyColumns || 80
    if (ui.diff) return DiffView(E, ui.diff, width, () => { ui.diff = null; redraw($) }) as never
    const { rows, more } = capRows(buildRows(st, ui))
    return TreePane(E, {
      branch: st.branch, isRepo: st.isRepo, project: st.root.split('/').pop() || 'project', counts: counts(st),
      rows, more, filter: ui.filter, changedOnly: ui.changedOnly, width,
    }, {
      press: (r) => void (r.kind === 'dir' ? openDir($, r.path) : openFile($, r.path)),
      find: (t) => { ui.filter = t; redraw($) },
      toggleChanged: () => { ui.changedOnly = !ui.changedOnly; redraw($) },
      collapse: () => { st.open.clear(); redraw($) },
    }) as never
  })
}
