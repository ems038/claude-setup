import { expect, test } from 'bun:test'

const rules = await Bun.file(new URL('../rules.md', import.meta.url)).text()

test('constitution covers the binding rulings', () => {
  for (const needle of [
    'Agents never commit and never push',
    'one commit per run',
    'Run scope',
    'one gate at the end of the run',
    'replace the gate with his own testing method',
    'at most 10 phases',
    'approved_by_matej',
    '.superpowers/runs/current-phase.json',
    '/phase-run',
    'ralph-loop',
    '<role>-<task>',
    'Think Before Coding',
    'Simplicity First',
    'Surgical Changes',
    'Goal-Driven Execution',
    'Turns are never limited',
    'bounded by rounds (≤ 3 per agent) and the story-point budget',
    'ONE fresh-context code-reviewer',
    'Do not instruct agents to double-check or re-verify their own work with another agent',
    'the gate runs once per run, at its end',
    'fix_rounds_max` (default 3)',
    'At most 3 re-briefs',
    'never told its points',
    'the paper-review team runs in-process',
    'cannot be caught by name',
  ]) expect(rules).toContain(needle)
})

test('constitution never limits turns', () => {
  expect(rules).not.toMatch(/max_?turns/i)
})
