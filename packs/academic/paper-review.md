# Team paper review

Reviewed revision of a manuscript, one comment at a time. Workflow
`packs/agent-governance/workflows/paper-review.js` (installed as the skill
`paper-review`), roles in `packs/agent-governance/agents/`.

## Team

| Role | Does | Based on |
|---|---|---|
| `paper-editor` | revises the manuscript for one comment; later applies the manager's instructions | Karpathy "surgical changes"; internal writing rules |
| `comment-reviewer` | every request of the comment answered, nothing extra, meaning unchanged | obra/superpowers task reviewer; re-review protocol of Imbad0202/academic-research-skills |
| `citation-reviewer` | reference exists and is the right work (Crossref); cited text states the idea; journal style, fallback ISO 690:2022 Harvard | Imbad0202 integrity and claim-alignment agents; K-Dense citation-management; skill `citace-iso690` |
| `readability-reviewer` | joins to surrounding text, sentence and paragraph structure, technical load, register for the journal's readers | quarto-dev/q2 reader-expectations; Gopen & Swan; Williams |
| `stats-reviewer` | numbers agree across the paper and with result files; formulas; statistical procedure and reporting; logic | K-Dense statistical-analysis; SAMPL; ASA 2016; REFORMS |
| `paper-review-manager` | rules on each finding with a reason, hears rebuttals, writes the log and the before/after record | pedrohcgs adjudicate-review; Imbad0202 editorial synthesizer |

## One unit (= one comment)

1. Editor snapshots the manuscript (`snapshots/<id>-before.tex`), revises, builds, snapshots the draft.
2. Four reviewers read the diff in parallel and return findings (severity, location, evidence, exact proposal).
3. Manager rules on every finding: accept, modify, reject, or defer (real but outside the comment).
4. Reviewers whose findings were not accepted may maintain, withdraw or amend.
5. Manager gives final rulings and numbered edit instructions.
6. Editor applies them; the comment reviewer checks that exactly those were applied (at most `fix_rounds_max` rounds).
7. Manager appends the unit to the review log and to the before/after record.

Units run one after another because they edit the same file.

## Inputs

Write a briefs file first: general rules at the top (scope = the comment, meaning
preserved, which new references are allowed, who the readers are), then one section
`## <id>` per comment with the quoted comment and what to do. Put the full texts of
cited sources in one directory; the citation reviewer can only confirm what it can read.

```
args = {
  manuscript, bib, build_cmd,
  workdir,            // holds snapshots/
  briefs,             // path to the briefs file
  sources,            // directory with full texts or abstracts of cited works
  journal,            // name and readership, one paragraph
  style_docs: [...],  // journal reference rules, fallback citation rules
  data_docs: [...],   // result files, validation reports, code
  log, record,        // output files (appended)
  units: [{ id, comment }],
  fix_rounds_max: 2,
  use_roles: true     // false = general agents read the role files (needed in a session started before the roles were installed)
}
```

Outputs: `log` (findings, rulings, rebuttals, instructions, open questions, per unit)
and `record` (comment quoted, before/after of every change, what was done and why).

## Cost

About 9–12 agent runs per comment. A manuscript with 15 comments is a long run;
agree the scope with the authors before starting.

## Limits

- The team does what the comment asks and nothing more; other defects are listed as
  out-of-scope observations for the authors.
- A citation whose full text is not available is marked unverifiable, not confirmed.
- The humanizer pass and the final content freeze stay outside this workflow
  (writing pipeline in the project `CLAUDE.md`).

## Review view (artifact)

Moved to the skill `paper-review-artifact` (`claude/skills/paper-review-artifact/`, installed in `~/.claude/skills/`):
builder, working template, read-only share template and the rules (whole manuscript, proposals or change history
set into the text, decisions per item). Run `python3 ~/.claude/skills/paper-review-artifact/build.py config.json`.
