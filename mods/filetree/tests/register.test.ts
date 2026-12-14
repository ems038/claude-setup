import { describe, expect, mock, test } from 'claude-code/testing'

// Host tests: they take the mod host fixture ($, on), so bun skips them; `claude plugin test .` runs them.
const PANE = { plugin: 'filetree', component: 'Pane', requestId: 'filetree', surface: 'terminal', props: { bodyColumns: 80 } }
const ran = (o: { exitCode?: number; stdout?: string }) => ({ value: { exitCode: 0, stdout: '', stderr: '', ...o } })
// The process.run input field that holds the argv is not in our sources: take the first string array.
const argvOf = (e: unknown): string[] => (Object.values(e as object).find(Array.isArray) as string[] | undefined) ?? []
const G = ['git', '--literal-pathspecs', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', '/repo']
const gate = () => { let open!: () => void; const shut = new Promise<void>((r) => { open = r }); return { shut, open } }
// A repo at /repo holding a.ts and .env; `hold` keeps every call of that git subcommand pending until released.
// `real` maps a path to where it lands; the test may swap it (the first test hook to answer wins).
function repo(on: Parameters<Parameters<typeof test>[1]>[1], over: { status?: object; hold?: string; runs?: string[][]; real?: (p: string) => string } = {}) {
  const g = gate()
  on('session.cwd', () => ({ value: '/repo' }) as never)
  on('process.run', async (_$, e) => {
    const args = argvOf(e)
    over.runs?.push(args)
    if (over.hold && args.includes(over.hold)) await g.shut
    if (args.includes('rev-parse')) return ran({ stdout: '/repo\n' }) as never
    if (args.includes('ls-files')) return ran({ stdout: 'a.ts\0.env\0' }) as never
    if (args.includes('status')) return ran({ stdout: '# branch.head main\0', ...over.status }) as never
    if (args.includes('diff')) return ran({ stdout: 'diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-a\n+b\n' }) as never
    return ran({}) as never
  })
  on('fs.stat', (_$, e) => {
    const p = (e as { path: string }).path
    return { value: { kind: 'file', size: 1, mtimeMs: 0, isLink: false, realPath: over.real ? over.real(p) : p } } as never
  })
  on('fs.read', () => ({ value: 'SECRET=1' }) as never)
  return g
}

describe('register', () => {
  test('Read then Write to a new file in a new folder marks read and created; the file shows ?', async ($, on) => {
    const clock = mock.clock(on)
    const argv: string[][] = []
    const order: string[] = []
    on('session.cwd', () => ({ value: '/repo' }) as never)
    on('process.run', (_$, e) => {
      const args = argvOf(e)
      argv.push(args)
      if (args.includes('rev-parse')) return ran({ stdout: '/repo\n' }) as never
      if (args.includes('ls-files')) return ran({ stdout: 'src/a.ts\0newdir/new.ts\0' }) as never
      // Real git: without --untracked-files=all a new folder shows as `? newdir/`, never its files.
      if (args.includes('status')) return ran({ stdout: `# branch.oid abc\0# branch.head main\0? ${args.includes('--untracked-files=all') ? 'newdir/new.ts' : 'newdir/'}\0` }) as never
      return ran({}) as never
    })
    on('fs.exists', () => { order.push('exists'); return { value: false } as never })
    on('tool.call', () => { order.push('tool'); return { result: 'ok' } })
    await $.tool.call({ tool: 'Read', file_path: '/repo/src/a.ts' } as never)
    await $.tool.call({ tool: 'Write', file_path: '/repo/newdir/new.ts', content: 'x' } as never)
    await $.tool.call({ tool: 'Read', file_path: '/elsewhere/b.ts' } as never)
    expect(order).toEqual(['tool', 'exists', 'tool', 'tool'])
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: '⎇ main' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 read' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 created' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'newdir' })).toBeDefined()
    expect(argv).toContainEqual([...G, 'ls-files', '-z', '-co', '--exclude-standard'])
    await pane.press({ key: 'row:newdir' })
    expect(await pane.find({ type: 'Text', text: 'new.ts' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '  ?' })).toBeDefined() // the git cell, only on new.ts
    await pane.unmount()
  })

  test('/files opens the filetree pane', async ($, on) => {
    const opened: unknown[] = []
    on('session.cwd', () => ({ value: '/repo' }) as never)
    on('process.run', () => ran({ exitCode: 128 }) as never)
    on('fs.list', () => ({ value: [] }) as never)
    on('ui.open', (_$, e) => { opened.push(e); return { value: { isPlaced: true } } as never })
    await $.command.run({ command: 'files', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } } as never)
    expect(opened).toContainEqual(expect.objectContaining({ id: 'filetree' }))
  })

  test('not a git repo: plain listing, no crash (review focus 4)', async ($, on) => {
    on('session.cwd', () => ({ value: '/plain' }) as never)
    on('process.run', () => ran({ exitCode: 128, stdout: '' }) as never)
    on('fs.list', () => ({ value: [{ name: 'notes.md', kind: 'file', size: 3 }, { name: 'img', kind: 'dir', size: 0 }] }) as never)
    const clock = mock.clock(on)
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: 'plain · no git' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'notes.md' })).toBeDefined()
    await pane.unmount()
  })

  test('Loading… shows at once, before the first refresh completes', async ($, on) => {
    const clock = mock.clock(on)
    const g = repo(on, { hold: 'status' })
    const pane = await $.ui.mount(PANE as never)
    expect(await pane.find({ type: 'Text', text: 'Loading…' })).toBeDefined()
    g.open()
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: 'Loading…' })).toBeUndefined()
    expect(await pane.find({ type: 'Text', text: '⎇ main' })).toBeDefined()
    await pane.unmount()
  })

  test('a failed git call shows its first stderr line above the rows', async ($, on) => {
    const clock = mock.clock(on)
    repo(on, { status: { exitCode: 128, stdout: '', stderr: 'fatal: bad object HEAD\nhint: run fsck\n' } })
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: '! git status failed: fatal: bad object HEAD' })).toBeDefined()
    await pane.unmount()
  })

  test('a file press shows loading diff… before git answers; Back returns focus to that row', async ($, on) => {
    const clock = mock.clock(on)
    const g = repo(on, { hold: 'diff' })
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    const pressing = pane.press({ key: 'row:a.ts' })
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: 'loading diff…' })).toBeDefined()
    g.open()
    await pressing
    expect(await pane.find({ type: 'Code' })).toBeDefined()
    await pane.press({ key: 'back' })
    expect((await pane.find({ key: 'row:a.ts' }))?.props.autoFocus).toBe(true)
    await pane.unmount()
  })

  test('a secret file and a symlink out of the root are never previewed', async ($, on) => {
    const clock = mock.clock(on)
    const runs: string[][] = []
    // link.md is untracked, so its preview is a file read (a tracked file shows git's diff, which follows no link).
    const over: Parameters<typeof repo>[1] = { runs, status: { stdout: '# branch.head main\0? link.md\0' } }
    repo(on, over)
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    await pane.press({ key: 'row:.env' })
    expect(await pane.find({ type: 'Text', text: 'secret file, not previewed' })).toBeDefined()
    expect(await pane.find({ type: 'Code' })).toBeUndefined()
    expect(runs.some((a) => a.includes('diff'))).toBe(false)
    await pane.press({ key: 'back' })
    over.real = (p) => (p === '/repo' ? p : '/etc/passwd')
    await pane.press({ key: 'row:link.md' })
    expect(await pane.find({ type: 'Text', text: 'outside the project, not previewed' })).toBeDefined()
    expect(await pane.find({ type: 'Code' })).toBeUndefined()
    await pane.unmount()
  })

  test('a closed or unplaced pane stops refreshing; its next render refreshes', async ($, on) => {
    const clock = mock.clock(on)
    const runs: string[][] = []
    repo(on, { runs })
    const placed = { id: 'filetree', title: 'Files', isShown: true, isFocused: true, isPlaced: true }
    let panes: object[] = [placed]
    on('ui.panes', () => ({ value: panes }) as never)
    on('tool.call', () => ({ result: 'ok' }))
    const statuses = () => runs.filter((a) => a.includes('status')).length
    // Past the 3 s throttle, a Bash call asks for a refresh.
    const bash = async () => { await clock.advance(3000); await $.tool.call({ tool: 'Bash', command: 'true' } as never); await clock.settle() }
    let pane = await $.ui.mount(PANE as never)
    await clock.settle()
    expect(statuses()).toBe(1)
    await bash()
    expect(statuses()).toBe(2) // placed: refreshes
    panes = [] // closed
    await bash()
    await bash()
    expect(statuses()).toBe(2)
    await pane.unmount()
    panes = [placed]
    pane = await $.ui.mount(PANE as never)
    await clock.settle()
    expect(statuses()).toBe(3)
    await pane.unmount()
  })

  test('a folder press redraws open before its listing arrives', async ($, on) => {
    const clock = mock.clock(on)
    const g = gate()
    on('session.cwd', () => ({ value: '/plain' }) as never)
    on('process.run', () => ran({ exitCode: 128 }) as never)
    on('fs.list', async (_$, e) => {
      if (JSON.stringify(e).includes('img')) { await g.shut; return { value: [{ name: 'a.png', kind: 'file', size: 1 }] } as never }
      return { value: [{ name: 'img', kind: 'dir', size: 0 }] } as never
    })
    const pane = await $.ui.mount(PANE as never)
    await clock.settle()
    const pressing = pane.press({ key: 'row:img' })
    await clock.settle()
    expect(await pane.find({ type: 'Text', text: '▾ ' })).toBeDefined()
    g.open()
    await pressing
    expect(await pane.find({ type: 'Text', text: 'a.png' })).toBeDefined()
    await pane.unmount()
  })
})
