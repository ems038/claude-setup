import { describe, expect, test } from 'claude-code/testing'

const spawnInput = (description: string, subagentType: string) => ({
  tool_use_id: 'tu1', prompt: 'do it', description, subagentType,
  provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5',
})

describe('register', () => {
  test('outside a run the mod is passive: no model rewrite (review focus 1, 2)', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'inherit', agentId: 'a1' }))
    const named = await $.agent.spawn(spawnInput('security-reviewer·P4', 'security-reviewer') as never)
    expect(named.model).toBe('inherit')
    const free = await $.agent.spawn(spawnInput('Explore codebase', 'Explore') as never)
    expect(free.model).toBe('inherit')
  })

  test('subagents cannot publish, nest sessions or touch the run header', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    for (const call of [
      { tool: 'Bash', command: 'gh pr merge 3' },
      { tool: 'Bash', command: 'claude -p "commit it"' },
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

  test('ralph skill from the model is denied', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    const r = await $.tool.call({ tool: 'Skill', skill: 'ralph-loop:ralph-loop' } as never)
    expect(r).toMatchObject({ deny: expect.any(String) })
  })
})
