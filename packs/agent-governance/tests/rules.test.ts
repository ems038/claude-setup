import { expect, test } from 'bun:test'

const rules = await Bun.file(new URL('../rules.md', import.meta.url)).text()

test('constitution covers the binding rulings', () => {
  for (const needle of [
    'Agents never commit',
    'one commit per run',
    'Run scope',
    'one gate at the end of the run',
    'replace the gate with his own testing method',
    'at most 10 phases',
    'approved_by_matej',
    '.superpowers/runs/current-phase.json',
    '/phase-run',
    'ralph-loop',
    '<role>·<task>',
    'Think Before Coding',
    'Simplicity First',
    'Surgical Changes',
    'Goal-Driven Execution',
    'bounded by maxTurns and the phase budget',
    'at most 3 rounds',
    'never told its points',
  ]) expect(rules).toContain(needle)
})
