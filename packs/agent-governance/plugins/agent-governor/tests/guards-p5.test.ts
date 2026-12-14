import { describe, expect, test } from 'claude-code/testing'
import { isCommitCommand, isEscapeCommand, isGuardedMcpTool, touchesRuns } from '../src/guards.ts'
import { matchesGlob, parsePhase, spawnDecision, type PhaseHeader } from '../src/phase.ts'

describe('P5 fixes: commit guard fails closed for subagents', () => {
  test('bypass forms found by security-reviewer·P5 are caught', () => {
    for (const cmd of [
      'git -c user.email=x commit -m x', 'git --no-pager commit', 'git --git-dir=.git push', 'git -C. commit',
      '/usr/bin/git commit -m x', 'sh -c "git commit -m x"', "bash -c 'git push'", 'echo `git commit -m x`',
      'git "commit" -m x', 'g=git; $g commit', 'echo commit | xargs git', 'git merge feat', 'git cherry-pick abc',
      'git revert HEAD', 'git am x.patch', 'git rebase main', 'git update-ref refs/heads/x y', 'git commit-tree t',
    ]) expect(isCommitCommand(cmd)).toBe(true)
  })
  test('read-only git stays allowed', () => {
    for (const cmd of ['git status', 'git diff abc', 'git log --oneline -5', 'git show HEAD:a.ts']) expect(isCommitCommand(cmd)).toBe(false)
  })
  test('remote writes and nested sessions', () => {
    for (const cmd of ['gh pr create -t x', 'gh pr merge 3', 'gh api repos/x', 'gh repo sync', 'claude -p "do it"', 'cd x && claude --resume']) expect(isEscapeCommand(cmd)).toBe(true)
    for (const cmd of ['gh pr view 3', 'echo claude', 'cat CLAUDE.md']) expect(isEscapeCommand(cmd)).toBe(false)
    // in-process helpers never drive agent sessions; reading the CLIs' sources stays allowed
    for (const cmd of ['agent-spawn implementer t1 --brief b.md', 'cd x && agent-send fixer-p1 --message go', '~/.local/bin/agent-merge x', 'bun bin/agent-spawn.ts x']) expect(isEscapeCommand(cmd)).toBe(true)
    for (const cmd of ['cat bin/agent-spawn.ts', 'grep -n agent-send SKILL.md', 'agent-board --json']) expect(isEscapeCommand(cmd)).toBe(false)
    expect(isGuardedMcpTool('mcp__plugin_github_github__merge_pull_request')).toBe(true)
    expect(isGuardedMcpTool('mcp__plugin_github_github__get_file_contents')).toBe(false)
  })
  test('phase header area is protected', () => {
    expect(touchesRuns('/r/.superpowers/runs/current-phase.json')).toBe(true)
    expect(touchesRuns('rm -f .superpowers/runs/current-phase.json')).toBe(true)
    expect(touchesRuns('src/a.ts')).toBe(false)
  })
})

describe('P5 fixes: phase rules', () => {
  const H: PhaseHeader = {
    plan: 'p', phase: 4, phases: [3, 4], name: 'x', tasks: [17], budget_tokens: 10, role_budgets: {}, fix_rounds_max: 2,
    gate: ['code-reviewer'], allowed_paths: {}, verify_cmd: 'true', approved_by_matej: true,
  }
  test('prototype names are not roles', () => {
    expect(spawnDecision(H, 'constructor·T17', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(null, 'constructor·T17', 0)).toEqual({ allow: true, managed: false })
  })
  test('gate names accepted for every phase of a multi-phase run', () => {
    expect(spawnDecision(H, 'code-reviewer·P3', 0)).toEqual({ allow: true, managed: true })
    expect(spawnDecision(H, 'code-reviewer·P2', 0)).toMatchObject({ allow: false })
  })
  test('header element types are checked', () => {
    expect(() => parsePhase(JSON.stringify({ ...H, tasks: ['17'] }))).toThrow('invalid phase header: tasks')
    expect(() => parsePhase(JSON.stringify({ ...H, gate: [1] }))).toThrow('invalid phase header: gate')
  })
  test('glob rejects parent segments', () => {
    expect(matchesGlob('src/../../x', 'src/**')).toBe(false)
  })
})

describe('commit review: run-header guard resists path tricks', () => {
  test('bash mentions of the governance area are denied in any form', () => {
    for (const cmd of ['rm .superpowers//runs/current-phase.json', 'cd .superpowers && rm runs/x', 'cat ./a/../.superpowers/./runs/x', 'echo {} > current-phase.json'])
      expect(touchesRuns(cmd)).toBe(true)
  })
  test('file paths are normalized before the check', () => {
    expect(touchesRuns('/r/.superpowers/./runs/current-phase.json')).toBe(true)
    expect(touchesRuns('/r/src/../.superpowers//runs/x.json')).toBe(true)
    expect(touchesRuns('/r/src/superpowers-notes.md')).toBe(false)
  })
})
