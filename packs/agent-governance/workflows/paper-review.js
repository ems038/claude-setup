export const meta = {
  name: 'paper-review',
  description: 'Team paper review: per comment, an editor revises the manuscript, four reviewers examine the change, a manager rules after a rebuttal round and writes the log and the before/after record.',
  whenToUse: 'Revising a manuscript for co-author or referee comments, or reviewing changes already made, with every change checked for compliance, citations, readability and statistics.',
  phases: [
    { title: 'Edit', detail: 'paper-editor revises the manuscript for one comment' },
    { title: 'Review', detail: 'comment, citation, readability and statistics reviewers in parallel' },
    { title: 'Adjudicate', detail: 'manager rules, reviewers rebut, manager decides' },
    { title: 'Fix', detail: 'editor applies accepted findings, compliance re-check' },
    { title: 'Record', detail: 'manager writes the review log and the before/after record' },
  ],
}

// args: {
//   manuscript, bib, build_cmd, workdir (holds briefs.md, snapshots/), briefs (path),
//   sources (dir with cited full texts), journal (name + readership, one paragraph),
//   style_docs (paths: journal reference rules, fallback citation rules),
//   data_docs (paths: result files, validation reports, code),
//   log (path), record (path),
//   units: [{ id, comment }]   // comment = exact quote; the brief is the section "## <id>" of briefs
//   fix_rounds_max (default 2), use_roles (default true)
// }
const a = args || {}
for (const k of ['manuscript', 'workdir', 'briefs', 'log', 'record', 'units', 'build_cmd']) {
  if (!a[k]) throw new Error(`args.${k} is required`)
}
const FIX_ROUNDS = a.fix_rounds_max || 2
const REVIEWERS = ['comment-reviewer', 'citation-reviewer', 'readability-reviewer', 'stats-reviewer']
const snap = (id, tag, ext) => `${a.workdir}/snapshots/${id}-${tag}.${ext || 'tex'}`

const REPORT = {
  type: 'object',
  required: ['status', 'summary', 'tests', 'concerns'],
  properties: {
    status: { type: 'string', enum: ['done', 'partial', 'blocked'] },
    summary: { type: 'string' },
    tests: { type: 'string' },
    concerns: { type: 'array', items: { type: 'string' } },
  },
}
const FINDINGS = {
  type: 'object',
  required: ['verdict', 'findings'],
  properties: {
    verdict: { type: 'string', enum: ['pass', 'fail'] },
    checked: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'severity', 'location', 'issue', 'proposal', 'confidence', 'in_scope'],
        properties: {
          id: { type: 'string' },
          severity: { type: 'string', enum: ['critical', 'important', 'minor'] },
          location: { type: 'string' },
          issue: { type: 'string' },
          proposal: { type: 'string' },
          confidence: { type: 'number' },
          in_scope: { type: 'boolean' },
        },
      },
    },
  },
}
const RULINGS = {
  type: 'object',
  required: ['rulings', 'instructions', 'questions'],
  properties: {
    rulings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['finding_id', 'reviewer', 'ruling', 'reason'],
        properties: {
          finding_id: { type: 'string' },
          reviewer: { type: 'string' },
          ruling: { type: 'string', enum: ['accept', 'modify', 'reject', 'defer'] },
          reason: { type: 'string' },
        },
      },
    },
    instructions: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'string' } },
  },
}
const REBUTTAL = {
  type: 'object',
  required: ['responses'],
  properties: {
    responses: {
      type: 'array',
      items: {
        type: 'object',
        required: ['finding_id', 'stance', 'argument'],
        properties: {
          finding_id: { type: 'string' },
          stance: { type: 'string', enum: ['maintain', 'withdraw', 'amend'] },
          argument: { type: 'string' },
          amended_proposal: { type: 'string' },
        },
      },
    },
  },
}

function run(role, id, phaseTitle, prompt, schema) {
  const opts = { label: `${role}·${id}`, phase: phaseTitle, schema }
  if (a.use_roles === false) {
    return agent(`Act strictly as the role defined in ~/.claude/agents/${role}.md: read that file first and follow it.\n\n${prompt}`, opts)
  }
  return agent(prompt, { ...opts, agentType: role })
}

const common = (u) =>
  `Unit ${u.id} of a team paper review.\n` +
  `Journal and readers: ${a.journal || 'see briefs file'}\n` +
  `Manuscript: ${a.manuscript}\nBibliography: ${a.bib || '-'}\n` +
  `Briefs file (general rules at the top, then section "## ${u.id}"): ${a.briefs}\n` +
  `Cited sources (full texts or abstracts): ${a.sources || '-'}\n` +
  `Reference style documents: ${(a.style_docs || []).join(', ') || '-'}\n` +
  `Data, result files, validation reports: ${(a.data_docs || []).join(', ') || '-'}\n` +
  `Build check: ${a.build_cmd}\n\n` +
  `Comment, quoted exactly:\n> ${u.comment}\n\n`

const reviewPrompt = (u, role, draftTag) =>
  common(u) +
  `Review the change made for this comment, within your remit as ${role}.\n` +
  `Diff of this unit: diff -u ${snap(u.id, 'before')} ${snap(u.id, draftTag)}` +
  (a.bib ? ` ; bibliography: diff -u ${snap(u.id, 'before', 'bib')} ${a.bib}` : '') +
  `\nRead the general rules and the section "## ${u.id}" in the briefs file, then the changed passages in the manuscript with their surroundings. ` +
  `The files are frozen while you review. Prefix finding ids with ${role[0].toUpperCase()}${role === 'citation-reviewer' ? 'i' : role === 'comment-reviewer' ? 'o' : ''}. ` +
  `If nothing in this unit falls within your remit, return verdict "pass" with no findings.`

const open = (r) => (r && r.findings ? r.findings : [])
const results = []

for (const u of a.units) {
  log(`Unit ${u.id}: edit`)
  const edit = await run('paper-editor', u.id, 'Edit',
    common(u) +
    `Before changing anything run: mkdir -p ${a.workdir}/snapshots && cp ${a.manuscript} ${snap(u.id, 'before')}` +
    (a.bib ? ` && cp ${a.bib} ${snap(u.id, 'before', 'bib')}` : '') + `\n` +
    `Then revise the manuscript for this comment as the section "## ${u.id}" of the briefs file says, under the general rules at the top of that file. ` +
    `Earlier units have already changed the manuscript; build on its current state and do not undo their changes. ` +
    `Allowed paths: the manuscript` + (a.bib ? ` and the bibliography` : '') + `.\n` +
    `When the build check passes run: cp ${a.manuscript} ${snap(u.id, 'draft')}`,
    REPORT)
  if (!edit || edit.status === 'blocked') {
    results.push({ id: u.id, stage: 'edit', edit })
    log(`Unit ${u.id} stopped at edit (${edit ? edit.status : 'no result'})`)
    return { stopped: u.id, results }
  }

  const reviews = await parallel(REVIEWERS.map((r) => () => run(r, u.id, 'Review', reviewPrompt(u, r, 'draft'), FINDINGS)))
  const byRole = {}
  REVIEWERS.forEach((r, i) => { byRole[r] = reviews[i] })
  const missing = REVIEWERS.filter((r) => !byRole[r])
  if (missing.length) log(`Unit ${u.id}: no result from ${missing.join(', ')}`)
  const total = REVIEWERS.reduce((n, r) => n + open(byRole[r]).length, 0)
  log(`Unit ${u.id}: ${total} finding(s)`)

  let rulings = { rulings: [], instructions: [], questions: [] }
  let rebuttals = {}
  let finalRulings = null
  let fix = null
  let recheck = null
  let rounds = 0

  if (total > 0) {
    rulings = await run('paper-review-manager', u.id, 'Adjudicate',
      common(u) +
      `Rule on every finding below (first round). Read the passages and the evidence yourself. ` +
      `Diff of the unit: diff -u ${snap(u.id, 'before')} ${snap(u.id, 'draft')}\n` +
      `Editor's report: ${JSON.stringify(edit)}\n\nFindings by reviewer:\n${JSON.stringify(byRole)}\n\n` +
      `Return rulings for all findings. Leave "instructions" empty in this round unless no ruling is reject, modify or defer.`,
      RULINGS) || rulings

    const contested = REVIEWERS.filter((r) => rulings.rulings.some((x) => x.reviewer === r && x.ruling !== 'accept'))
    if (contested.length) {
      const reb = await parallel(contested.map((r) => () => run(r, u.id, 'Adjudicate',
        common(u) +
        `Rebuttal round. The manager ruled on your findings. Answer only the rulings you disagree with (maintain / withdraw / amend), with evidence.\n` +
        `Diff of the unit: diff -u ${snap(u.id, 'before')} ${snap(u.id, 'draft')}\n` +
        `Your findings: ${JSON.stringify(open(byRole[r]))}\n` +
        `Manager's rulings on them: ${JSON.stringify(rulings.rulings.filter((x) => x.reviewer === r))}`,
        REBUTTAL)))
      contested.forEach((r, i) => { rebuttals[r] = reb[i] })
    }

    finalRulings = await run('paper-review-manager', u.id, 'Adjudicate',
      common(u) +
      `Final round. Give the final ruling on every finding and the numbered edit instructions for the editor (exact location, text to replace, replacement text). ` +
      `Where a reviewer maintained or amended a finding, read the passage again and answer the argument.\n` +
      `Diff of the unit: diff -u ${snap(u.id, 'before')} ${snap(u.id, 'draft')}\n` +
      `Findings: ${JSON.stringify(byRole)}\nFirst-round rulings: ${JSON.stringify(rulings)}\nRebuttals: ${JSON.stringify(rebuttals)}`,
      RULINGS) || rulings

    let instructions = finalRulings.instructions || []
    while (instructions.length && rounds < FIX_ROUNDS) {
      rounds += 1
      fix = await run('paper-editor', u.id, 'Fix',
        common(u) +
        `Fix mode, round ${rounds}/${FIX_ROUNDS}. Apply exactly these instructions from the manager and nothing else, then run the build check:\n` +
        instructions.map((s, i) => `${i + 1}. ${s}`).join('\n') +
        `\nWhen the build check passes run: cp ${a.manuscript} ${snap(u.id, 'after')}` + (a.bib ? ` && cp ${a.bib} ${snap(u.id, 'after', 'bib')}` : ''),
        REPORT)
      recheck = await run('comment-reviewer', u.id, 'Fix',
        common(u) +
        `Re-check after fixes. Verify that each instruction below was applied as written and that nothing else changed. ` +
        `Diff of the fix round: diff -u ${snap(u.id, 'draft')} ${snap(u.id, 'after')}\nInstructions:\n` +
        instructions.map((s, i) => `${i + 1}. ${s}`).join('\n') +
        `\nReport a finding only for an instruction not applied, applied differently, or an unrequested change; put the corrective instruction in "proposal".`,
        FINDINGS)
      instructions = open(recheck).filter((f) => f.in_scope !== false).map((f) => `${f.location}: ${f.proposal}`)
    }
    if (instructions.length) log(`Unit ${u.id}: ${instructions.length} instruction(s) still open after ${rounds} fix round(s)`)
  }

  const record = await run('paper-review-manager', u.id, 'Record',
    common(u) +
    `Write the records for this unit.\n` +
    `If ${snap(u.id, 'after')} does not exist, first run: cp ${a.manuscript} ${snap(u.id, 'after')}` + (a.bib ? ` && cp ${a.bib} ${snap(u.id, 'after', 'bib')}` : '') + `\n` +
    `Before and after text comes from: diff -u ${snap(u.id, 'before')} ${snap(u.id, 'after')}` + (a.bib ? ` and diff -u ${snap(u.id, 'before', 'bib')} ${snap(u.id, 'after', 'bib')}` : '') + `\n` +
    `Append one section "## ${u.id}" to the review log ${a.log} and one section "## ${u.id}" to the before/after record ${a.record} (create a file with a title and a one-paragraph introduction if it does not exist; never rewrite earlier sections). Allowed paths: those two files.\n\n` +
    `Material:\nEditor's report: ${JSON.stringify(edit)}\nFindings: ${JSON.stringify(byRole)}\nFirst-round rulings: ${JSON.stringify(rulings)}\nRebuttals: ${JSON.stringify(rebuttals)}\nFinal rulings: ${JSON.stringify(finalRulings)}\nFix report: ${JSON.stringify(fix)}\nRe-check: ${JSON.stringify(recheck)}\nFix rounds: ${rounds}`,
    REPORT)

  const fr = finalRulings ? finalRulings.rulings : []
  results.push({
    id: u.id,
    edit: edit.status,
    findings: total,
    accepted: fr.filter((x) => x.ruling === 'accept' || x.ruling === 'modify').length,
    rejected: fr.filter((x) => x.ruling === 'reject').length,
    deferred: fr.filter((x) => x.ruling === 'defer').length,
    questions: finalRulings ? finalRulings.questions : [],
    open_after_fix: recheck ? open(recheck).filter((f) => f.in_scope !== false).length : 0,
    fix_rounds: rounds,
    record: record ? record.status : 'no result',
    concerns: edit.concerns,
  })
}

return { results }
