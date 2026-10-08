import { describe, expect, test } from 'claude-code/testing'
import { formatAgentName, parseAgentName } from '../src/names.ts'

describe('agent names', () => {
  test('parses role·task', () => {
    expect(parseAgentName('implementer·T17')).toEqual({ role: 'implementer', task: 'T17' })
    expect(parseAgentName('code-reviewer·P4')).toEqual({ role: 'code-reviewer', task: 'P4' })
  })
  test('rejects unmanaged labels', () => {
    expect(parseAgentName('Explore codebase')).toBe(null)
    expect(parseAgentName('implementer-T17')).toBe(null)
    expect(parseAgentName('implementer·X1')).toBe(null)
  })
  test('formats', () => {
    expect(formatAgentName('fixer', 'T3')).toBe('fixer·T3')
  })
})
