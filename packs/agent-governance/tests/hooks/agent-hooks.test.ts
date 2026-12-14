import { expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readState, writeState } from '../../bin/lib/state.ts'

const HOOKS = join(import.meta.dir, '../../hooks')

function setup(allowedPaths = ['src/a/']) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'hooks-')))
  const wt = join(root, '.claude/worktrees/implementer-t1')
  mkdirSync(join(wt, 'src/a'), { recursive: true })
  mkdirSync(join(wt, 'src/b'), { recursive: true })
  writeState(root, { run: 'r', sessions: { 'implementer-t1': {
    name: 'implementer-t1', role: 'implementer', task: 't1', sessionId: '1234abcd-5555', worktree: wt,
    branch: 'worktree-implementer-t1', storyPoints: 3, round: 0, status: 'running', ownerInterventions: 0, allowedPaths, startedAt: 'x',
  } } })
  return { root, wt }
}

function hook(name: string, payload: object, env: Record<string, string> = {}) {
  const p = Bun.spawnSync(['bash', join(HOOKS, 'agent-hook.sh'), name], {
    stdin: new TextEncoder().encode(JSON.stringify(payload)),
    env: { ...process.env, CLAUDE_CODE_AGENT: 'implementer', CLAUDE_PROJECT_DIR: String((payload as { cwd?: string }).cwd ?? ''), ...env },
  })
  return { code: p.exitCode, err: p.stderr.toString(), out: p.stdout.toString() }
}

const bash = (cwd: string, command: string) => hook('guard', { tool_name: 'Bash', tool_input: { command }, cwd })
const edit = (cwd: string, file_path: string) => hook('guard', { tool_name: 'Edit', tool_input: { file_path }, cwd })

test('guard blocks push, PR creation and spawning, allows commit', () => {
  const { wt } = setup()
  for (const c of ['git push origin x', 'gh pr create --fill', 'agent-spawn implementer t2 --brief b', 'claude --bg "x"', 'cd src && git push']) {
    const r = bash(wt, c)
    expect(r.code).toBe(2)
    expect(r.err.length).toBeGreaterThan(0)
  }
  expect(bash(wt, 'git add -A && git commit -m "feat: x"').code).toBe(0)
})

test('guard finds forbidden commands nested in bash -c and command substitution', () => {
  const { wt } = setup()
  expect(bash(wt, 'bash -c "git push origin x"').code).toBe(2)
  expect(bash(wt, 'echo $(git -C . push)').code).toBe(2)
  expect(bash(wt, 'sh -c "claude --bg x"').code).toBe(2)
  expect(bash(wt, 'git commit -m "fix: push button styles"').code).toBe(0)
})

test('guard allows edits inside allowed paths and blocks the rest', () => {
  const { wt, root } = setup()
  expect(edit(wt, join(wt, 'src/a/x.ts')).code).toBe(0)
  expect(edit(wt, 'src/a/y.ts').code).toBe(0)
  expect(edit(wt, join(wt, '.claude/agent-report.json')).code).toBe(0)
  expect(edit(wt, join(wt, 'src/b/x.ts')).code).toBe(2)
  expect(edit(wt, join(root, 'src/a/x.ts')).code).toBe(2)
})

test('guard blocks shell writes outside allowed paths (redirect, tee, sed -i) and symlink escapes', () => {
  const { wt, root } = setup()
  expect(bash(wt, 'echo x > src/a/ok.txt').code).toBe(0)
  expect(bash(wt, 'echo x > ../other.txt').code).toBe(2)
  expect(bash(wt, 'echo x >> src/b/no.txt').code).toBe(2)
  expect(bash(wt, 'echo x | tee -a src/b/no.txt').code).toBe(2)
  expect(bash(wt, "sed -i '' 's/a/b/' src/b/x.ts").code).toBe(2)
  expect(bash(wt, 'echo x > /tmp/scratch.txt').code).toBe(0)
  symlinkSync(root, join(wt, 'src/a/escape'))
  expect(edit(wt, join(wt, 'src/a/escape/secret.txt')).code).toBe(2)
})

test('a read-only role may only write its report and question', () => {
  const { wt } = setup([])
  expect(edit(wt, join(wt, 'src/a/x.ts')).code).toBe(2)
  expect(edit(wt, join(wt, '.claude/agent-question.md')).code).toBe(0)
})

test('hooks are silent no-ops outside agent worktrees', () => {
  const plain = realpathSync(mkdtempSync(join(tmpdir(), 'plain-')))
  expect(bash(plain, 'git push')).toEqual({ code: 0, err: '', out: '' })
  expect(hook('guard', { tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: plain }, { CLAUDE_CODE_AGENT: '' }).code).toBe(0)
})

test('intervention counts only untagged prompts and never touches the round', () => {
  const { root, wt } = setup()
  hook('intervention', { prompt: '[agent-brief] do it', cwd: wt })
  hook('intervention', { prompt: '[manager round 1] again', cwd: wt })
  hook('intervention', { prompt: 'stop, use the other parser', cwd: wt })
  const rec = readState(root).sessions['implementer-t1']
  expect(rec.ownerInterventions).toBe(1)
  expect(rec.round).toBe(0)
  const events = readFileSync(join(root, '.superpowers/runs/events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  expect(events).toHaveLength(1)
  expect(events[0]).toMatchObject({ name: 'implementer-t1', kind: 'owner-prompt' })
})

test('attention logs always and opens a tmux pane only inside tmux and below 3 panes', () => {
  const { root, wt } = setup()
  const log = join(root, 'tmux.log')
  const fake = join(root, 'fake-tmux')
  writeFileSync(fake, `#!/bin/bash\necho "$@" >> ${log}\n[ "$1" = "list-panes" ] && echo ""\nexit 0\n`)
  chmodSync(fake, 0o755)
  hook('attention', { notification_type: 'agent_needs_input', cwd: wt }, { AGENT_TMUX_BIN: fake })
  expect(existsSync(log)).toBe(false)
  hook('attention', { notification_type: 'agent_needs_input', cwd: wt }, { AGENT_TMUX_BIN: fake, TMUX: '/tmp/tmux-1/default,1,0' })
  const calls = readFileSync(log, 'utf8')
  expect(calls).toContain('split-window')
  expect(calls).toContain('claude attach 1234abcd')
  const events = readFileSync(join(root, '.superpowers/runs/events.jsonl'), 'utf8').trim().split('\n')
  expect(events).toHaveLength(2)
})

// --- review fixes -------------------------------------------------------------------------------

test('identity comes from CLAUDE_PROJECT_DIR, so a fake worktree path in cwd cannot switch the guard off', () => {
  const { wt } = setup()
  const fake = join(wt, 'src/a/x/.claude/worktrees/z')
  mkdirSync(fake, { recursive: true })
  const r = hook('guard', { tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: fake }, { CLAUDE_PROJECT_DIR: wt })
  expect(r.code).toBe(2)
})

test('an agent worktree without a readable run record fails closed', () => {
  const { root, wt } = setup()
  writeFileSync(join(root, '.superpowers/runs/sessions.json'), '{broken')
  expect(bash(wt, 'echo hi').code).toBe(2)
  writeState(root, { run: 'r', sessions: {} })
  expect(edit(wt, join(wt, 'src/a/x.ts')).code).toBe(2)
  expect(hook('guard', { tool_name: 'Read', tool_input: { file_path: join(wt, 'src/a/x.ts') }, cwd: wt }).code).toBe(0)
})

test('quoted text is not mistaken for commands or redirect targets', () => {
  const { wt } = setup()
  for (const c of ['git commit -m "refactor: a -> b"', 'python3 -c "print(2>1)"', 'git commit -m "docs: claude hooks"', 'rg agent-spawn src/', "echo 'git push' > src/a/notes.txt"]) {
    expect(bash(wt, c).code).toBe(0)
  }
})

test('git escapes are blocked: global options, aliases, ref rewrites and other repos', () => {
  const { wt } = setup()
  for (const c of ['git --no-pager push', 'git -c alias.p=push p', 'git update-ref refs/heads/main HEAD', 'git -C ../../.. reset --hard', 'git branch -f main HEAD', 'echo x &> src/b/no.txt', 'cd ../../.. && echo x > src/a/f.ts', 'cp src/a/x.ts ../../../x.ts']) {
    expect({ c, code: bash(wt, c).code }).toEqual({ c, code: 2 })
  }
  expect(bash(wt, 'git -C src/a status').code).toBe(0)
})

test('.claude/ is never writable for an agent, whatever its allowed paths say (settings reload live)', () => {
  const { wt } = setup(['.claude/', 'src/a/'])
  for (const f of ['.claude/settings.local.json', '.claude/settings.json', '.claude/skills/x/SKILL.md', '.claude/agents/x.md']) {
    expect({ f, code: edit(wt, join(wt, f)).code }).toEqual({ f, code: 2 })
  }
  expect(bash(wt, 'echo {} > .claude/settings.local.json').code).toBe(2)
  expect(edit(wt, join(wt, '.claude/agent-report.json')).code).toBe(0)
})
