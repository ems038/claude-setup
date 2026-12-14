import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const pack = new URL('..', import.meta.url).pathname
const skillPath = join(pack, 'skills/phase-run/SKILL.md')
const skill = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : ''
// Built from parts so this file does not match the run goal's grep itself.
const WORKFLOW = 'workflows/' + 'phase-run.js'
const RETIRED = ['max' + 'Turns', WORKFLOW]
// Names of the form agent-x that are not CLIs in bin/.
const NOT_CLI = new Set(['agent-governor', 'agent-governance'])

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules') return []
    const p = join(dir, name)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

test('skill frontmatter: name phase-run, description about sessions', () => {
  const front = skill.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? ''
  expect(front).toMatch(/^name: phase-run$/m)
  expect(front).toMatch(/^description: .*session/m)
})

test('every CLI the skill names exists in bin/, and the core ones are named', () => {
  // agent-report.json, agent-guard.sh … are files, not CLIs
  const named = new Set([...skill.matchAll(/\bagent-[a-z]+\b(?![.\-/])/g)].map((m) => m[0]).filter((n) => !NOT_CLI.has(n)))
  for (const cli of ['agent-spawn', 'agent-send', 'agent-board', 'agent-merge']) expect(named).toContain(cli)
  for (const cli of named) expect(`${cli}: ${existsSync(join(pack, 'bin', `${cli}.ts`))}`).toBe(`${cli}: true`)
})

test('skill encodes the run rulings', () => {
  for (const needle of [
    'approved_by_matej: true', 'verify_cmd', 'round 0', 'fixer', '1.6×', 'simplifier', 'code-reviewer',
    'security-reviewer', 'design-reviewer', 'agent-report.json', 'agent-question.md', 'Monitor',
  ]) expect(skill).toContain(needle)
  expect(skill).toMatch(/never .*turn/i)
})

test('subagent engine retired: no file in the pack references it', () => {
  expect(existsSync(join(pack, WORKFLOW))).toBe(false)
  // ledger.ts stays: the Agents pane still lists built-in in-process helpers (Explore …) from it
  for (const gone of ['watchdog', 'packet', 'decide', 'manager']) {
    expect(existsSync(join(pack, `plugins/agent-governor/src/${gone}.ts`))).toBe(false)
  }
  // dated research records under docs/research/ are history, not guidance: they keep their wording
  const hits = files(pack).filter((f) => !f.includes('/docs/research/')).flatMap((f) => RETIRED.filter((r) => readFileSync(f, 'utf8').includes(r)).map((r) => `${f.slice(pack.length)}: ${r}`))
  expect(hits).toEqual([])
})
