import { describe, expect, mock, test } from 'claude-code/testing'

// The process.run input field that holds the argv is not in our sources: take the first string array.
const argvOf = (e: unknown): string[] => (Object.values(e as object).find(Array.isArray) as string[] | undefined) ?? []

const spawnInput = (description: string, subagentType: string) => ({
  tool_use_id: 'tu1', prompt: 'do it', description, subagentType,
  provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5',
})

describe('register', () => {
  test('a roster role is denied as a subagent: it runs as its own session via agent-spawn', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'inherit', agentId: 'a1' }))
    for (const role of ['implementer', 'security-reviewer']) {
      const r = await $.agent.spawn(spawnInput(`${role}·T1`, role) as never)
      expect(r).toMatchObject({ deny: expect.stringContaining(`agent-spawn ${role} <task>`) })
    }
  })

  test('a prefixed or re-cased roster role is denied too', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'inherit', agentId: 'a1' }))
    for (const type of ['superpowers:code-reviewer', 'Code-Reviewer']) {
      const r = await $.agent.spawn(spawnInput('review', type) as never)
      expect(r).toMatchObject({ deny: expect.stringContaining('agent-spawn code-reviewer <task>') })
    }
  })

  test('built-in subagents and the paper-review team are not denied and keep their model', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'inherit', agentId: 'a1' }))
    for (const type of ['Explore', 'general-purpose', 'claude-code-guide', 'paper-editor', 'comment-reviewer']) {
      const r = await $.agent.spawn(spawnInput('Explore codebase', type) as never)
      expect(r).toMatchObject({ model: 'inherit', agentId: 'a1' })
    }
  })

  test('subagents cannot publish, nest sessions or touch the run header', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    for (const call of [
      { tool: 'Bash', command: 'gh pr merge 3' },
      { tool: 'Bash', command: 'claude -p "commit it"' },
      { tool: 'Bash', command: 'agent-spawn implementer t1 --brief b.md' },
      { tool: 'Bash', command: 'agent-send fixer-p1 --message go' },
      { tool: 'Bash', command: 'agent-merge implementer-t1' },
      { tool: 'Bash', command: 'rm .superpowers/runs/current-phase.json' },
      { tool: 'Write', file_path: '/r/.superpowers/runs/current-phase.json', content: '{}' },
      { tool: 'mcp__plugin_github_github__push_files' },
    ]) expect(await $.tool.call({ ...call, agentId: 'a1' } as never)).toMatchObject({ deny: expect.any(String) })
    expect(await $.tool.call({ tool: 'Write', file_path: '/r/.superpowers/runs/current-phase.json', content: '{}' } as never)).toMatchObject({ result: 'ok' })
  })

  test('subagent commit is denied; main loop commit runs (review focus 5)', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    const sub = await $.tool.call({ tool: 'Bash', command: 'git commit -m x', agentId: 'a1' } as never)
    expect(sub).toMatchObject({ deny: expect.any(String) })
    const main = await $.tool.call({ tool: 'Bash', command: 'git commit -m x' } as never)
    expect(main).toMatchObject({ result: 'ok' })
  })

  test('the sessions poll runs agent-board only while the project has a run state (sessions.json)', async ($, on) => {
    const clock = mock.clock(on)
    const board: string[][] = []
    let hasRun = false
    on('session.cwd', () => ({ value: '/repo' }) as never)
    on('fs.exists', (_$, e) => ({ value: hasRun && String((e as { path?: string }).path).endsWith('.superpowers/runs/sessions.json') }) as never)
    on('ui.panes', () => ({ value: [{ id: 'overview', isPlaced: true }] }) as never)
    on('ui.open', () => ({ value: { isPlaced: true } }) as never)
    on('ui.status', () => ({ value: undefined }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    on('process.run', (_$, e) => {
      if (argvOf(e)[0] === 'agent-board') board.push(argvOf(e))
      return { value: { exitCode: 0, stdout: '[]', stderr: '' } } as never
    })
    await $.session.start({ source: 'startup', cwd: '/repo' } as never).catch(() => undefined)
    await clock.advance(10_000)
    expect(board).toEqual([])
    hasRun = true
    await clock.advance(3_000)
    expect(board).toContainEqual(['agent-board', '--json'])
  })

  test('ralph skill from the model is denied', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    const r = await $.tool.call({ tool: 'Skill', skill: 'ralph-loop:ralph-loop' } as never)
    expect(r).toMatchObject({ deny: expect.any(String) })
  })
})
