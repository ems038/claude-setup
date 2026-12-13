import { describe, expect, test } from 'claude-code/testing'
import { agentIdentity, formatAgentName, parseAgentName } from '../src/names.ts'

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
  test('every spawn gets a name and context, managed or not', () => {
    expect(agentIdentity('implementer·T17', 'implementer')).toEqual({ role: 'implementer', task: 'T17', title: 'implementer·T17', managed: true })
    expect(agentIdentity('Map e2e-simulator-service architecture', 'Explore'))
      .toEqual({ role: 'explore', task: 'map-e2e-simulator-service', title: 'Map e2e-simulator-service architecture', managed: false })
    expect(agentIdentity('explorer·player-limits', 'explorer'))
      .toEqual({ role: 'explorer', task: 'player-limits', title: 'explorer·player-limits', managed: false })
    expect(agentIdentity('Find usages', 'caveman:cavecrew-investigator').role).toBe('cavecrew-investigator')
    expect(agentIdentity('', '')).toEqual({ role: 'agent', task: 'task', title: 'agent', managed: false })
  })
})
