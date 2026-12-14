import { describe, expect, test } from 'claude-code/testing'

// Host tests: they take the mod host fixture ($, on), so bun skips them; `claude plugin test .` runs them.
const PANE = { plugin: 'filetree', component: 'Pane', requestId: 'filetree', surface: 'terminal', props: { bodyColumns: 80 } }
const ran = (o: { exitCode?: number; stdout?: string }) => ({ value: { exitCode: 0, stdout: '', stderr: '', ...o } })
// The process.run input field that holds the argv is not in our sources: take the first string array.
const argvOf = (e: unknown): string[] => (Object.values(e as object).find(Array.isArray) as string[] | undefined) ?? []

describe('register', () => {
  test('Read then Write to a new file in a new folder marks read and created', async ($, on) => {
    const argv: string[][] = []
    const order: string[] = []
    on('session.cwd', () => ({ value: '/repo' }) as never)
    on('process.run', (_$, e) => {
      const args = argvOf(e)
      argv.push(args)
      if (args.includes('rev-parse')) return ran({ stdout: '/repo\n' }) as never
      if (args.includes('ls-files')) return ran({ stdout: 'src/a.ts\0newdir/new.ts\0' }) as never
      if (args.includes('status')) return ran({ stdout: '# branch.oid abc\0# branch.head main\0? newdir/new.ts\0' }) as never
      return ran({}) as never
    })
    on('fs.exists', () => { order.push('exists'); return { value: false } as never })
    on('tool.call', () => { order.push('tool'); return { result: 'ok' } })
    await $.tool.call({ tool: 'Read', file_path: '/repo/src/a.ts' } as never)
    await $.tool.call({ tool: 'Write', file_path: '/repo/newdir/new.ts', content: 'x' } as never)
    await $.tool.call({ tool: 'Read', file_path: '/elsewhere/b.ts' } as never)
    expect(order).toEqual(['tool', 'exists', 'tool', 'tool'])
    const pane = await $.ui.mount(PANE as never)
    expect(await pane.find({ type: 'Text', text: '⎇ main' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 read' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: '1 created' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'newdir' })).toBeDefined()
    expect(argv).toContainEqual(['git', '-C', '/repo', 'ls-files', '-z', '-co', '--exclude-standard'])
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
    const pane = await $.ui.mount(PANE as never)
    expect(await pane.find({ type: 'Text', text: 'plain · no git' })).toBeDefined()
    expect(await pane.find({ type: 'Text', text: 'notes.md' })).toBeDefined()
    await pane.unmount()
  })
})
