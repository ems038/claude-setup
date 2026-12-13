---
name: paper-review-artifact
description: Review artifact for academic texts (journal article, thesis chapter, grant text) in LaTeX or DOCX. Renders the WHOLE manuscript as one page and places proposals or the history of changes at the passage they concern, with per-item decisions, manual edits and comments. Use EVERY time Matej asks for a plan, review, proposal or overview of changes to an academic text ("plán zapracování připomínek", "review článku", "ukaž změny", "před a po", "artefakt k připomínkám", comments from a co-author, supervisor or referee), and before building any other kind of page for such a request.
---

# paper-review-artifact

Matej (2026-11-26, after a plan for co-author comments came out as a list of cards): a review page for a text is
always the whole text, typeset, with the proposals or the change history set into it. A detached list of comments
with before/after snippets is not acceptable, because he cannot judge a sentence without its surroundings.

## Rules

1. **Whole manuscript, always.** Render the full text from the `.tex` (or from a `.docx` converted with pandoc to
   LaTeX first). Never a page that shows only the commented passages.
2. **Everything sits in the text.** A proposal, a reviewer finding or a past change is anchored to its block and
   shown there: struck original + green proposed wording inline, and the box with the comment, the plan and the
   variants directly under that block. A comment about a figure, table or heading anchors to that block.
3. **Two modes, one builder.**
   - *Proposals* (nothing applied yet): omit `baseline`; every item is a finding with `inline` wording.
   - *History* (changes applied): `baseline` + `final` (+ `stages`), word-level diff, moved blocks, findings on top.
   Both can be combined (applied changes plus open proposals).
4. **The author decides per item** in the page (variants or accept / reject / own wording), can rewrite a block,
   comment on a line or a selection, and message the session. Nothing is applied to the manuscript before that.
5. **Scope:** proposals follow the comment and nothing more; a defect found elsewhere goes into a separate note.
6. Look and notes module come from `review-artifact-kit` and `artifact-annotate` (inlined by the builder). Quiet
   updates apply: do not republish under Matej's hands.
7. A read-only copy for a co-author is `share.html` (config key `share`): whole final text, changes marked, no controls.

## Build

```
python3 ~/.claude/skills/paper-review-artifact/build.py config.json
```

Config: `title`, `eyebrow`, `final` (path to .tex), optional `baseline`, `stages` [{id, path}], `flat_stage`,
`flat_map`, `out`, `pdf` (TikZ figures are cut from it as page images), `bib` (author–year labels), `comments`
{id: quoted comment}, `findings` (path to JSON), `facts` [[label, value]], optional `share`.

Finding fields: `id` (also the db key), `label`, `unit` (comment id), `author`, `title`, `comment` (verbatim
quote), `find` (substring of ONE source line of the block; the builder derives the sentence), `problem` (what is
wrong or how it will be handled), `proposal` (final wording only, no explanations; write `USD` instead of `$`),
`inline`, `options` [[key, label, description]] with the recommended one first, `need`, `noaction`, `note`,
or the older `who` + `stance` (ano | upravit | ne) for reviewer findings.

`inline` says how the proposal sits in the text: `replace` (strike the sentence, show the new one after it),
`before` (insert before the sentence), `after` (new text at the end of the block), `block` (strike the whole
block), absent (box only: figures, lists, rewrites whose wording comes later).

The builder prints `finding not anchored: <id>` for a `find` that matches no block. Fix every one before publishing.

## Publish

Supporting files: `figures/*` used by the manuscript and `pages/*` written by the builder, with `root` = the
output folder. Capabilities:

```json
{"db": {"rules": [{"path": "notes", "read": "admin", "write": "admin"}, {"path": "decisions", "read": "admin", "write": "admin"}, {"path": "edits", "read": "admin", "write": "admin"}, {"path": "changes", "read": "admin", "write": "admin"}]}, "user": {}, "comments": {}}
```

Check once in the debug Chrome before publishing: number of `ins.sug`, that struck ranges do not swallow the
inserted wording, one screenshot of a block with a proposal.

## Processing the author's input

Read `decisions` (finding id → `decision`: variant key, accept, reject or custom + `text`), `changes`, `edits`
and queued `notes` with `ArtifactData`; apply to the manuscript; rebuild; republish to the same URL on his go.
A project keeps a small script that turns its own plan data into `findings.json` + `config.json` and calls the
builder (example: `phd/dizertace/article/tfsc/madzik-2026-11-26/build.py`).

## Limits

LaTeX is the native input. Math is typeset with MathJax, tables are rendered, TikZ comes as a page image.
Sentence boundaries are found by `. `, so a proposal for a sentence with an abbreviation in the middle may need
`block` or `after` instead of `replace`.
