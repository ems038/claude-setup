import { describe, expect, test } from 'claude-code/testing'
import { isCommitCommand, isRalphSkill, normalizeCommand, ralphArgsProblem, toRepoPath } from '../src/guards.ts'

describe('guards', () => {
  test('commit detection', () => {
    expect(isCommitCommand('git commit -m "x"')).toBe(true)
    expect(isCommitCommand('cd a && git commit -qm x')).toBe(true)
    expect(isCommitCommand('git -C repo push origin main')).toBe(true)
    expect(isCommitCommand('git status && git diff')).toBe(false)
    // fail closed for subagents (security-reviewer·P5): any git + history-writing word is denied
    expect(isCommitCommand('echo "git commit"')).toBe(true)
  })
  test('ralph detection', () => {
    expect(isRalphSkill('ralph-loop:ralph-loop')).toBe(true)
    expect(isRalphSkill('superpowers:brainstorming')).toBe(false)
  })
  test('ralph args need --max-iterations', () => {
    expect(ralphArgsProblem('fix the tests --max-iterations 5')).toBe(null)
    expect(ralphArgsProblem('fix the tests')).toContain('--max-iterations')
  })
  test('normalize', () => {
    expect(normalizeCommand('  bunx   vitest run\n --project unit ')).toBe('bunx vitest run --project unit')
  })
  test('repo-relative paths', () => {
    expect(toRepoPath('/r/apps/a.ts', '/r')).toBe('apps/a.ts')
    expect(toRepoPath('apps/a.ts', '/r')).toBe('apps/a.ts')
    expect(toRepoPath('/other/a.ts', '/r')).toBe('/other/a.ts')
  })
})
