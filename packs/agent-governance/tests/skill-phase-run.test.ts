import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const pack = new URL('..', import.meta.url).pathname
const skillPath = join(pack, 'skills/phase-run/SKILL.md')
const skill = existsSync(skillPath) ? readFileSync(skillPath, 'utf8') : ''
// Built from parts so this file does not match the run goal's grep itself.
const WORKFLOW = 'workflows/' + 'phase-run.js'
const WATCHDOG = 'watch' + 'dog'
const RETIRED = ['max' + 'Turns', WORKFLOW, WATCHDOG]
// Repo root docs that describe the pack (docs/research/ and docs/superpowers/ are history).
const ROOT_DOCS = ['claude-setup.md', '.claude-plugin/marketplace.json'].map((f) => join(pack, '../..', f))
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

test('skill encodes the gate-fix rulings', () => {
  for (const needle of [
    // a re-review is a fresh reviewer: a removed one cannot be re-briefed
    '<role>-gate-p<phase>-r<k>', 'only when the gate ends',
    // the Monitor skips rows already handled and stops when agent-board fails
    '.superpowers/runs/handled.txt', 'until ! out=$(agent-board --json) ||',
    'relative to the repo root',
    'parts of `verify_cmd` that need them',
  ]) expect(skill).toContain(needle)
  expect(skill).not.toContain('agent-send code-reviewer-p')
  expect(skill).toMatch(/reviewer[^\n]*\.claude\/agent-report\.json|\.claude\/agent-report\.json[^\n]*reviewer/i)
})

test('subagent engine retired: no file in the pack references it', () => {
  expect(existsSync(join(pack, WORKFLOW))).toBe(false)
  // ledger.ts stays: the Agents pane still lists built-in in-process helpers (Explore …) from it
  for (const gone of [WATCHDOG, 'packet', 'decide', 'manager']) {
    expect(existsSync(join(pack, `plugins/agent-governor/src/${gone}.ts`))).toBe(false)
  }
  // dated research records under docs/research/ are history, not guidance: they keep their wording.
  // install.sh names the workflow only to delete it from older installs.
  const scanned = [...files(pack).filter((f) => !f.includes('/docs/research/') && !f.endsWith('/install.sh')), ...ROOT_DOCS]
  const hits = scanned.flatMap((f) => RETIRED.filter((r) => readFileSync(f, 'utf8').includes(r)).map((r) => `${relative(pack, f)}: ${r}`))
  expect(hits).toEqual([])
  expect(readFileSync(join(pack, 'install.sh'), 'utf8').split('\n').filter((l) => l.includes(WORKFLOW))).toEqual([expect.stringMatching(/^rm -f /)])
})
