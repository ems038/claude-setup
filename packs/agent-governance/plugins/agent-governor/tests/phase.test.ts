import { describe, expect, test } from 'claude-code/testing'
import { allowedPaths, matchesGlob, parsePhase, spawnDecision, type PhaseHeader } from '../src/phase.ts'

const H: PhaseHeader = {
  plan: 'p', phase: 4, name: 'Mesh', tasks: [17, 18], budget_tokens: 40_000_000,
  role_budgets: { implementer: 6_000_000 }, fix_rounds_max: 2,
  gate: ['simplifier', 'code-reviewer', 'security-reviewer'],
  allowed_paths: { '17': ['apps/shell/src/lib/core/**'] }, verify_cmd: 'bun test', approved_by_matej: true,
}

describe('parsePhase', () => {
  test('accepts a valid header', () => {
    expect(parsePhase(JSON.stringify(H)).phase).toBe(4)
  })
  test('rejects missing fields', () => {
    expect(() => parsePhase('{"phase": 1}')).toThrow('invalid phase header')
  })
})

describe('spawnDecision', () => {
  test('no phase → allow unmanaged (review focus 1, 2)', () => {
    expect(spawnDecision(null, 'implementer·T17', 0)).toEqual({ allow: true, managed: false })
    expect(spawnDecision(null, 'Explore codebase', 0)).toEqual({ allow: true, managed: false })
  })
  test('unapproved phase → passive', () => {
    expect(spawnDecision({ ...H, approved_by_matej: false }, 'whatever', 0)).toEqual({ allow: true, managed: false })
  })
  test('active phase allows planned task roles and gate roles', () => {
    expect(spawnDecision(H, 'implementer·T17', 0)).toEqual({ allow: true, managed: true })
    expect(spawnDecision(H, 'security-reviewer·P4', 0)).toEqual({ allow: true, managed: true })
  })
  test('active phase denies unplanned agents', () => {
    expect(spawnDecision(H, 'implementer·T99', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'test-analyst·P4', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'Explore codebase', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'hacker·T17', 0)).toMatchObject({ allow: false })
  })
  test('planner may always re-plan the phase', () => {
    expect(spawnDecision(H, 'planner·P4', 0)).toEqual({ allow: true, managed: true })
  })
  test('exhausted phase budget denies', () => {
    expect(spawnDecision(H, 'implementer·T18', 40_000_000)).toMatchObject({ allow: false })
  })
})

describe('paths', () => {
  test('glob', () => {
    expect(matchesGlob('apps/shell/src/lib/core/a/b.ts', 'apps/shell/src/lib/core/**')).toBe(true)
    expect(matchesGlob('apps/shell/src/x.ts', 'apps/shell/src/lib/core/**')).toBe(false)
    expect(matchesGlob('add.js', 'add.js')).toBe(true)
    expect(matchesGlob('src/a.ts', 'src/*.ts')).toBe(true)
    expect(matchesGlob('src/a/b.ts', 'src/*.ts')).toBe(false)
  })
  test('allowedPaths per task, null when unscoped', () => {
    expect(allowedPaths(H, 'T17')).toEqual(['apps/shell/src/lib/core/**'])
    expect(allowedPaths(H, 'T18')).toBe(null)
    expect(allowedPaths(H, 'P4')).toBe(null)
    expect(allowedPaths(null, 'T17')).toBe(null)
  })
})
