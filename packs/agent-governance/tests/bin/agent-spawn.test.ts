import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnAgent, type Deps } from '../../bin/agent-spawn.ts'
import { readState, writeState } from '../../bin/lib/state.ts'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'spawn-'))
  const agentsDir = join(root, 'agents')
  mkdirSync(agentsDir)
  for (const r of ['implementer', 'code-reviewer']) writeFileSync(join(agentsDir, `${r}.md`), '---\nname: x\n---\n')
  const brief = join(root, 'brief.md')
  writeFileSync(brief, 'Implement the parser.')
  const calls: string[][] = []
  const deps: Deps = {
    agentsDir,
    now: () => '2026-12-13T00:00:00Z',
    runClaude: async (args) => {
      calls.push(args)
      if (args[0] === 'agents') return { code: 0, stdout: JSON.stringify([{ id: '1234abcd', sessionId: '1234abcd-5555-6666', name: 'implementer-t1' }]), stderr: '' }
      return { code: 0, stdout: '  claude attach 1234abcd    open in this terminal\n', stderr: '' }
    },
  }
  return { root, brief, calls, deps }
}

test('spawns a background session with the exact flags and records it', async () => {
  const { root, brief, calls, deps } = setup()
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/a/', 'tests/a/', '--points', '3'], root, deps)
  expect(res).toEqual({ code: 0, out: 'implementer-t1' })
  const bg = calls.find((c) => c[0] === "--bg")!
  expect(bg.slice(0, 11)).toEqual(['--bg', '--worktree', 'implementer-t1', '--name', 'implementer-t1', '--agent', 'implementer',
    '--permission-mode', 'bypassPermissions', '--strict-mcp-config', '--settings'])
  const settings = JSON.parse(bg[11])
  expect(settings.remoteControlAtStartup).toBe(false)
  // the worktree starts from the root's current HEAD (the run branch), not origin/<default>
  expect(settings.worktree).toEqual({ baseRef: 'head' })
  expect(settings.permissions.deny).toEqual(expect.arrayContaining(['Bash(git push:*)', 'Bash(gh pr create:*)', 'Bash(claude:*)', 'Bash(agent-spawn:*)']))
  const prompt = bg[12]
  expect(prompt.startsWith('[agent-brief] Implement the parser.')).toBe(true)
  expect(prompt).toContain('Do not commit')
  expect(prompt).toContain('src/a/')
  const rec = readState(root).sessions['implementer-t1']
  expect(rec).toMatchObject({ role: 'implementer', task: 'T1', sessionId: '1234abcd-5555-6666', branch: 'worktree-implementer-t1',
    storyPoints: 3, round: 0, status: 'running', ownerInterventions: 0, allowedPaths: ['src/a/', 'tests/a/'] })
  expect(rec.worktree).toBe(join(root, '.claude/worktrees/implementer-t1'))
})

// Four running reviewer records a–d; `claude agents` lists the given rows plus the session a spawn starts.
function fourReviewers(root: string, deps: Deps, rows: object[] | null) {
  const sessions: Record<string, any> = {}
  for (const n of ['a', 'b', 'c', 'd']) sessions[`code-reviewer-${n}`] = { name: `code-reviewer-${n}`, role: 'code-reviewer', status: 'running', allowedPaths: [], sessionId: `${n.repeat(4)}0000-x` }
  writeState(root, { run: 'r', sessions })
  deps.runClaude = async (args) => args[0] === 'agents'
    ? rows ? { code: 0, stdout: JSON.stringify([...rows, { id: '1234abcd', sessionId: '1234abcd-5555-6666', pid: 9, state: 'working' }]), stderr: '' } : { code: 1, stdout: '', stderr: 'down' }
    : { code: 0, stdout: '  claude attach 1234abcd    open in this terminal\n', stderr: '' }
}
const row = (n: string, pid: number | null, state: string) => ({ id: `${n.repeat(4)}0000`, sessionId: `${n.repeat(4)}0000-x`, pid, state })

test('refuses a fifth running session', async () => {
  const { root, brief, deps } = setup()
  fourReviewers(root, deps, ['a', 'b', 'c', 'd'].map((n) => row(n, 100, 'working')))
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('4 agents')
})

test('only really live sessions hold a slot: finished reviewers waiting for removal do not', async () => {
  const live = setup()
  fourReviewers(live.root, live.deps, [row('a', 100, 'working'), row('b', 101, 'done'), row('c', null, 'working'), row('d', 102, 'blocked')])
  expect(await spawnAgent(['implementer', 'T1', '--brief', live.brief, '--paths', 'src/'], live.root, live.deps)).toEqual({ code: 0, out: 'implementer-t1' })
  // `claude agents` unreadable: every active record counts (fails closed)
  const blind = setup()
  fourReviewers(blind.root, blind.deps, null)
  expect((await spawnAgent(['implementer', 'T1', '--brief', blind.brief, '--paths', 'src/'], blind.root, blind.deps)).out).toContain('4 agents')
})

test('refuses overlapping writer paths', async () => {
  const { root, brief, deps } = setup()
  writeState(root, { run: 'r', sessions: { 'implementer-t0': { name: 'implementer-t0', role: 'implementer', status: 'running', allowedPaths: ['src/'] } as any } })
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/a.ts'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('overlap')
})

test('refuses a duplicate name and an unknown role', async () => {
  const { root, brief, deps } = setup()
  writeState(root, { run: 'r', sessions: { 'implementer-t1': { name: 'implementer-t1', role: 'implementer', status: 'running', allowedPaths: ['x/'] } as any } })
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'y/'], root, deps)).code).toBe(1)
  const unknown = await spawnAgent(['wizard', 'T2', '--brief', brief], root, deps)
  expect(unknown.code).toBe(1)
  expect(unknown.out).toContain('unknown role')
})

test('usage errors exit 2 and a failed spawn leaves no record', async () => {
  const { root, brief, deps } = setup()
  expect((await spawnAgent(['implementer'], root, deps)).code).toBe(2)
  const failing: Deps = { ...deps, runClaude: async () => ({ code: 1, stdout: '', stderr: 'boom' }) }
  const res = await spawnAgent(['implementer', 'T9', '--brief', brief, '--paths', 'z/'], root, failing)
  expect(res.code).toBe(1)
  expect(readState(root).sessions['implementer-t9']).toBeUndefined()
})

// --- review fixes -------------------------------------------------------------------------------

function listing(rows: object[][]) {
  // successive `claude agents --json` answers; the last one repeats
  let n = 0
  return () => JSON.stringify(rows[Math.min(n++, rows.length - 1)])
}

test('the post-spawn lookup matches on the session id prefix, retries, and fails loudly without a match', async () => {
  const { root, brief, deps } = setup()
  const answers = listing([[], [], [{ sessionId: '1234abcd-5555-6666', name: 'implementer-t1' }]])
  const retrying: Deps = { ...deps, sleep: async () => {}, runClaude: async (args) => args[0] === 'agents'
    ? { code: 0, stdout: answers(), stderr: '' } : { code: 0, stdout: '  claude attach 1234abcd    open in this terminal\n', stderr: '' } }
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, retrying)).code).toBe(0)
  expect(readState(root).sessions['implementer-t1'].sessionId).toBe('1234abcd-5555-6666')
  const never: Deps = { ...retrying, runClaude: async (args) => args[0] === 'agents'
    ? { code: 0, stdout: '[]', stderr: '' } : { code: 0, stdout: '  claude attach 9999aaaa    open\n', stderr: '' } }
  const res = await spawnAgent(['implementer', 'T2', '--brief', brief, '--paths', 'lib/'], root, never)
  expect(res.code).toBe(1)
  expect(res.out).toContain('not listed')
  expect(readState(root).sessions['implementer-t2']).toBeUndefined()
})

test('refuses names that are still open or whose worktree exists; lost sessions free their slot', async () => {
  const { root, brief, deps } = setup()
  writeState(root, { run: 'r', sessions: { 'implementer-t1': { name: 'implementer-t1', role: 'implementer', status: 'done', allowedPaths: ['x/'], sessionId: 'dead0000-1' } as any } })
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'y/'], root, deps)).out).toContain('duplicate')
  mkdirSync(join(root, '.claude/worktrees/implementer-t3'), { recursive: true })
  expect((await spawnAgent(['implementer', 'T3', '--brief', brief, '--paths', 'z/'], root, deps)).out).toContain('worktree exists')
  const sessions: Record<string, any> = {}
  for (const n of ['a', 'b', 'c', 'd']) sessions[`code-reviewer-${n}`] = { name: `code-reviewer-${n}`, role: 'code-reviewer', status: 'running', allowedPaths: [], sessionId: `${n}${n}${n}${n}0000-x` }
  writeState(root, { run: 'r', sessions })
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, deps)
  expect(res.code).toBe(0)
  expect(readState(root).sessions['code-reviewer-a'].status).toBe('lost')
})

test('a held spawn lock refuses instead of racing, and agent files are excluded from git', async () => {
  const { root, brief, deps } = setup()
  Bun.spawnSync(['git', 'init', '-q', root])
  mkdirSync(join(root, '.superpowers/runs'), { recursive: true })
  writeFileSync(join(root, '.superpowers/runs/spawn.lock'), String(process.pid))
  const locked = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, { ...deps, sleep: async () => {} })
  expect(locked.code).toBe(1)
  expect(locked.out).toContain('another spawn')
  Bun.spawnSync(['rm', join(root, '.superpowers/runs/spawn.lock')])
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, deps)).code).toBe(0)
  const exclude = await Bun.file(join(root, '.git/info/exclude')).text()
  expect(exclude).toContain('.claude/agent-report.json')
  expect(exclude).toContain('.claude/agent-question.md')
})

test('agent sessions run in the Claude Code sandbox: no git store writes, private caches, no credentials, no web or MCP', async () => {
  const { root, brief, calls, deps } = setup()
  Bun.spawnSync(['git', 'init', '-q', root])
  Bun.spawnSync(['git', '-C', root, 'remote', 'add', 'origin', 'git@gitlab.example.com:team/app.git'])
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, deps)).code).toBe(0)
  const bg = calls.find((c) => c[0] === '--bg')!
  const settings = JSON.parse(bg[bg.indexOf('--settings') + 1])
  const { sandbox, env, permissions } = settings
  const wt = join(root, '.claude/worktrees/implementer-t1')
  expect(sandbox).toMatchObject({ enabled: true, allowUnsandboxedCommands: false, failIfUnavailable: true })
  expect(JSON.stringify(sandbox.filesystem.allowWrite ?? [])).not.toContain('.git')
  expect(sandbox.filesystem.denyWrite).toEqual(expect.arrayContaining([join(root, '.git'), join(wt, '.git'), join(root, '.superpowers')]))
  expect(sandbox.filesystem.denyRead).toEqual(expect.arrayContaining(['~/.ssh', '~/.aws', '~/.config/gh', '~/.claude/agent-meter']))
  expect(sandbox.network.allowLocalBinding).toBe(true)
  expect(sandbox.network.deniedDomains).toEqual(expect.arrayContaining(['github.com', 'gitlab.com', 'gitlab.example.com']))
  for (const k of ['XDG_CACHE_HOME', 'BUN_INSTALL_CACHE_DIR', 'UV_CACHE_DIR', 'npm_config_cache']) expect(env[k]).toStartWith('/tmp/claude/agent-cache/implementer-t1')
  expect(permissions.deny).toEqual(expect.arrayContaining(['WebFetch', 'WebSearch', 'Read(~/.ssh/**)']))
  expect(bg).toContain('--strict-mcp-config')
})

test('roles that research the web keep WebFetch', async () => {
  const { root, brief, calls, deps } = setup()
  Bun.spawnSync(['bash', '-c', `printf -- '---\nname: x\n---\n' > ${join(deps.agentsDir, 'citation-reviewer.md')}`])
  expect((await spawnAgent(['citation-reviewer', 'P1', '--brief', brief], root, deps)).code).toBe(0)
  const bg = calls.find((c) => c[0] === '--bg')!
  expect(JSON.parse(bg[bg.indexOf('--settings') + 1]).permissions.deny).not.toContain('WebFetch')
})

test('allowed paths may not cover .claude/ (live-reloaded settings, hooks run unsandboxed)', async () => {
  const { root, brief, deps } = setup()
  for (const p of ['.claude/', '.claude/settings.json', './.claude', '.']) {
    const res = await spawnAgent(['implementer', `T-${p.length}`, '--brief', brief, '--paths', p], root, deps)
    expect({ p, code: res.code }).toEqual({ p, code: 1 })
  }
})

test('allowed paths are root-relative: an absolute path under the root is rewritten, outside it or with .. refused', async () => {
  const { root, brief, calls, deps } = setup()
  const ok = await spawnAgent(['implementer', 'abs', '--brief', brief, '--paths', join(root, 'src/a/'), 'tests/a/'], root, deps)
  expect(ok.code).toBe(0)
  expect(readState(root).sessions['implementer-abs'].allowedPaths).toEqual(['src/a/', 'tests/a/'])
  expect(calls.find((c) => c[0] === '--bg')!.at(-1)).toContain('Allowed paths: src/a/, tests/a/.')
  for (const [p, why] of [['/etc/', 'outside the project root'], [`${root}-other/src/`, 'outside the project root'], ['src/../../x/', '..'], ['..', '..'], [`${root}/src/../..`, '..']]) {
    const res = await spawnAgent(['implementer', `bad-${p.length}`, '--brief', brief, '--paths', p], root, deps)
    expect({ p, code: res.code }).toEqual({ p, code: 1 })
    expect(res.out).toContain(why)
  }
})

test('an allowed path with whitespace is refused: zsh passes an unsplit $VAR as one argument', async () => {
  const { root, brief, deps } = setup()
  const res = await spawnAgent(['implementer', 'ws', '--brief', brief, '--paths', 'src/a/ tests/a/', '--points', '1'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('whitespace')
})
