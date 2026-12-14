import type { On } from 'claude-code'
import { diffArgv, failure, logArgv, lsFilesArgv, parseLog, parseLsFiles, parseStatus, rootArgv, statusArgv } from '../src/git.ts'
import { addListing, buildRows, capRows, clipSource, counts, diffHunks, emptyState, isSecret, markOf, markTool, previewRefusal, relPath, setFiles, toggle } from '../src/model.ts'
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
const ui = { filter: '', changedOnly: false, diff: null as DiffData | null, focus: '' } // focus: the file a diff was opened from
const listed = new Set<string>() // folders listed so far when the project is not a git repo
let rooted: Promise<void> | null = null
let opened = false
let stale = false
let refreshing = false
let loaded = false // the first refresh has completed
let lastError = '' // `<command> failed: <first stderr line>` of the last refresh, shown above the rows
let lastRefresh = 0

const why = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0]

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
  let error = ''
  try {
    lastRefresh = await $.clock.now() // the engine's clock, which a host test can move
    await ensureRoot($)
    if (st.isRepo) {
      const argvs = [lsFilesArgv(st.root), statusArgv(st.root), logArgv(st.root, SINCE)]
      const [ls, status, log] = await Promise.all(argvs.map((argv) => $.process.run(argv, { timeoutMs: GIT_TIMEOUT_MS })))
      error = [ls, status, log].map((r, i) => (r.exitCode === 0 ? '' : failure(argvs[i], r.stderr))).find(Boolean) ?? ''
      if (status.exitCode === 0) { const s = parseStatus(status.stdout); st.branch = s.branch; st.git = s.files }
      // Status paths join the listing so a staged deletion still shows its row.
      if (ls.exitCode === 0) setFiles(st, [...parseLsFiles(ls.stdout), ...st.git.keys()])
      if (log.exitCode === 0) st.committed = parseLog(log.stdout)
    } else {
      setFiles(st, [])
      st.dirs.clear()
      for (const dir of new Set(['', ...listed])) {
        await listDir($, dir).catch((err) => { listed.delete(dir); error ||= `list ${dir || '.'} failed: ${why(err)}` })
      }
    }
  } catch (err) { error = `refresh failed: ${why(err)}` /* keep the last good state */ } finally { refreshing = false; loaded = true }
  lastError = error
  redraw($)
}

// Never poll git faster than every REFRESH_MS; a request inside the window waits for the session tick.
// A closed or unplaced pane runs no git: `opened` resets and its next render refreshes again.
async function maybeRefresh($: Api): Promise<void> {
  if (!opened || !stale || (await $.clock.now()) - lastRefresh < REFRESH_MS) return
  const panes = await $.ui.panes().catch(() => [])
  if (panes.some((p) => p.id === PANE && p.isPlaced)) await refresh($)
  else opened = false
}

// Draw the arrow at once; a plain folder's listing follows.
async function openDir($: Api, path: string): Promise<void> {
  toggle(st, path)
  redraw($)
  if (st.isRepo || !st.open.has(path) || listed.has(path)) return
  await listDir($, path).catch((err) => { lastError = `list ${path} failed: ${why(err)}` })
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
  ui.focus = path
  ui.diff = { path, source: '', mark, note: 'loading diff…' }
  redraw($)
  let d: DiffData | null = null
  let changed = false
  try {
    // A secret's diff shows its content too: refuse before git.
    if (isSecret(path)) d = { path, source: '', mark, note: 'secret file, not previewed' }
    else if (tracked) {
      const r = await $.process.run(diffArgv(st.root, path), { timeoutMs: GIT_TIMEOUT_MS })
      changed = r.exitCode === 0 && r.stdout.trim() !== ''
      const h = changed ? diffHunks(r.stdout) : null // null: binary, mode-only, or one hunk over the limit
      if (h) d = { path, source: h.source, format: 'diff', mark, ...(h.dropped > 0 && { note: `${h.dropped} more hunk${h.dropped === 1 ? '' : 's'} not shown` }) }
    }
    const abs = `${st.root}/${path}`
    if (!d) {
      // fs.read follows symlinks (git diff does not): refuse a file that lands outside the root. A missing file rejects.
      const root = await $.fs.stat(st.root, { resolve: true }).catch(() => undefined)
      const refused = previewRefusal(path, root?.realPath, (await $.fs.stat(abs, { resolve: true })).realPath)
      if (refused) d = { path, source: '', mark, note: refused }
    }
    if (!d) {
      const text = await $.fs.read(abs)
      const c = clipSource(text)
      const notes = [noDiffReason(changed, tracked), c.clipped ? 'first 200 lines' : '', text ? '' : 'empty file']
      d = text.includes('\0') ? { path, source: '', mark, note: 'binary file' } : { path, source: c.source, mark, note: notes.filter(Boolean).join(' · ') }
    }
  } catch {
    d = { path, source: '', mark, note: 'cannot read this file (missing, too large or not allowed)' }
  }
  if (ui.diff?.path !== path) return // Back was pressed while it loaded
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
    void maybeRefresh($)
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
      if (!READ_TOOLS.has(e.tool)) { stale = true; void maybeRefresh($) }
    } catch { /* keep the tool result */ }
    return res
  }).catch(failOpen)

  // A closed pane runs no git; the next render (on /files) refreshes again.
  on('ui.close', async (_$, e, next) => {
    if (e.id === PANE) opened = false
    return next(e)
  })

  // Draw the current state at once; the first refresh redraws when it lands.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (!opened) { opened = true; void refresh($) }
    const E = $.ui.resolve(e) as never as Kit
    const width = e.props.bodyColumns || 80
    if (ui.diff) return DiffView(E, ui.diff, width, () => { ui.diff = null; redraw($) }) as never
    const { rows, more } = capRows(buildRows(st, ui))
    return TreePane(E, {
      branch: st.branch, isRepo: st.isRepo, project: st.root.split('/').pop() || 'project', counts: counts(st),
      rows, more, filter: ui.filter, changedOnly: ui.changedOnly, width, error: lastError, loading: !loaded, focus: ui.focus,
    }, {
      press: (r) => void (r.kind === 'dir' ? openDir($, r.path) : openFile($, r.path)),
      find: (t) => { ui.filter = t; redraw($) },
      toggleChanged: () => { ui.changedOnly = !ui.changedOnly; redraw($) },
      collapse: () => { st.open.clear(); redraw($) },
    }) as never
  })
}
