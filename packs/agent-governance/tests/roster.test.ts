import { expect, test } from 'bun:test'
import { ROSTER } from '../plugins/agent-governor/src/roster.ts'
import { spawnDeny } from '../plugins/agent-governor/src/sessions.ts'

const dir = new URL('../agents/', import.meta.url)
// Gate reviewers report through .claude/agent-report.json: Write for that file only (the agent guard confines it).
const REPORTERS = new Set(['code-reviewer', 'security-reviewer', 'design-reviewer', 'test-analyst', 'failure-hunter', 'spec-reviewer'])

function frontmatter(text: string): Record<string, string> {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) throw new Error('no frontmatter')
  const out: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0 && !line.startsWith(' ')) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
}

for (const [role, spec] of Object.entries(ROSTER)) {
  test(`${role}.md matches ROSTER`, async () => {
    const text = await Bun.file(new URL(`${role}.md`, dir)).text()
    const fm = frontmatter(text)
    expect(fm.name).toBe(role)
    expect(fm.model).toBe(spec.model)
    expect(fm.effort).toBe(spec.effort)
    expect(Object.keys(fm).join(' ')).not.toMatch(/max_?turns/i)
    expect(Object.keys(spec).join(' ')).not.toMatch(/max_?turns/i)
    // shell preloads must survive a non-git cwd or unset origin/HEAD
    for (const m of text.matchAll(/(?:^|\s)!`([^`]+)`/gm)) expect(m[1]).toContain('||')
    // built-in review skills preload `git diff origin/HEAD...` fatally
    expect(fm.skills ?? '').not.toMatch(/\b(security-review|code-review)\b/)
    expect(text).not.toMatch(/PROACTIVELY|MUST BE USED/i)
    expect(text).toContain('## Output contract')
    // head contract (docs/skill-authoring.md): governance blocks in lines 1-100
    const head = text.split('\n').slice(0, 100).join('\n')
    if (text.includes('## Role rules')) expect(head).toContain('## Role rules')
    expect(head).toContain('## Output contract')
    if (!spec.canWrite) expect(fm.tools ?? '').not.toMatch(REPORTERS.has(role) ? /\b(Edit|MultiEdit|NotebookEdit)\b/ : /\b(Edit|Write)\b/)
    if (REPORTERS.has(role)) {
      expect(fm.tools).toMatch(/\bWrite\b/)
      expect(text).toContain('Write only `.claude/agent-report.json`; change no other file.')
    }
  })
}

test('security roles never run on sonnet or haiku', () => {
  for (const r of ['security-reviewer', 'code-reviewer']) expect(ROSTER[r].model).toBe('opus')
})

test('every role workflows/paper-review.js runs in-process passes the governor spawn deny; every other roster role is denied', async () => {
  const wf = await Bun.file(new URL('../workflows/paper-review.js', import.meta.url)).text()
  const team = new Set([...wf.matchAll(/'([a-z]+(?:-[a-z]+)*-(?:reviewer|editor|manager))'/g)].map((m) => m[1]))
  expect(team).toEqual(new Set(['paper-editor', 'paper-review-manager', 'comment-reviewer', 'citation-reviewer', 'readability-reviewer', 'stats-reviewer']))
  for (const role of Object.keys(ROSTER)) expect(`${role}: ${spawnDeny(role) === null}`).toBe(`${role}: ${team.has(role)}`)
})
