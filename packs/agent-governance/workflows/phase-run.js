export const meta = {
  name: 'phase-run',
  description: 'Run an approved run (one or more plan phases): tasks with capped fix rounds, then one gate panel at the end. Stops for Matej.',
}

const h = args && args.header
if (!h || h.approved_by_matej !== true) throw new Error('Phase header missing or not approved by Matej')
if (!args.base) throw new Error('args.base (phase base commit) is required')

const REPORT = {
  type: 'object',
  required: ['status', 'summary', 'files', 'tests', 'concerns'],
  properties: {
    status: { type: 'string', enum: ['done', 'partial', 'blocked'] },
    summary: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    tests: { type: 'string' },
    concerns: { type: 'array', items: { type: 'string' } },
  },
}

const REVIEW = {
  type: 'object',
  required: ['verdict', 'findings'],
  properties: {
    verdict: { type: 'string', enum: ['pass', 'fail'] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['severity', 'file', 'issue'],
        properties: {
          severity: { type: 'string', enum: ['critical', 'important', 'minor'] },
          file: { type: 'string' },
          issue: { type: 'string' },
        },
      },
    },
  },
}

const GATE_REVIEWERS = ['code-reviewer', 'security-reviewer', 'test-analyst', 'failure-hunter', 'design-reviewer']

function run(role, id, prompt, schema) {
  return agent(prompt, {
    agentType: role,
    label: `${role}·${id}`,
    phase: id.startsWith('P') ? 'Gate' : `Task ${id}`,
    schema,
  })
}

function blocking(review) {
  return review ? review.findings.filter((f) => f.severity !== 'minor') : [{ severity: 'critical', file: '-', issue: 'review agent returned nothing' }]
}

const results = []
log(`${h.phases ? `Phases ${h.phases.join(', ')}` : `Phase ${h.phase}`} — ${h.name}: ${h.tasks.length} task(s), fix rounds ≤ ${h.fix_rounds_max}`)

for (const n of h.tasks) {
  const id = `T${n}`
  const brief = args.briefs[String(n)]
  if (!brief) throw new Error(`No brief for task ${n}`)
  const allowed = (h.allowed_paths[String(n)] || []).join(', ')
  const ctx = `Phase ${h.phase} (${h.name}), task ${id}.\nAllowed paths: ${allowed}\nBase commit: ${args.base}\nVerify command: ${h.verify_cmd}\nYou have at most 3 rounds with the manager: finish the whole job in this one and ask only when the brief leaves a decision open that the repo cannot settle.\n\n`

  const impl = await run('implementer', id, `${ctx}${brief}`, REPORT)
  if (!impl || impl.status !== 'done') {
    results.push({ id, stage: 'implement', impl })
    log(`${id} stopped at implement (${impl ? impl.status : 'no result'})`)
    return { phase: h.phase, stopped: id, results }
  }

  let review = await run('spec-reviewer', id, `${ctx}Review this task against its brief. Diff: git diff ${args.base} -- ${allowed}\n\nBrief:\n${brief}`, REVIEW)
  let round = 0
  while (blocking(review).length && round < h.fix_rounds_max) {
    round += 1
    const open = JSON.stringify(blocking(review))
    await run('fixer', id, `${ctx}Fix round ${round}/${h.fix_rounds_max}. Fix ONLY these findings:\n${open}`, REPORT)
    review = await run('spec-reviewer', id, `${ctx}Re-review: verify ONLY these findings are fixed:\n${open}`, REVIEW)
  }
  if (blocking(review).length) {
    results.push({ id, stage: 'review', review, rounds: round })
    log(`${id} still has blocking findings after ${round} round(s)`)
    return { phase: h.phase, stopped: id, results }
  }
  results.push({ id, impl, review, rounds: round })
}

const pid = `P${h.phase}`
const diff = `git diff ${args.base}`
if (h.gate.includes('simplifier')) {
  await run('simplifier', pid, `Phase ${h.phase} gate. Simplify the phase diff (${diff}) without changing behavior. Verify with: ${h.verify_cmd}`, REPORT)
}
const panelRoles = h.gate.filter((r) => GATE_REVIEWERS.includes(r))
const panel = await parallel(panelRoles.map((r) => () => run(r, pid, `Phase ${h.phase} gate review as ${r}. Diff: ${diff}. Verify command: ${h.verify_cmd}`, REVIEW)))

return { phase: h.phase, results, gate: panelRoles.map((role, i) => ({ role, review: panel[i] })) }
