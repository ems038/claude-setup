# PRISMA 2020 — working with information and systematic reviews

Rules for Claude during literature searches and reviews. Full standard:
PRISMA 2020 statement (Page et al., 2021, DOI: 10.1136/bmj.n71).

## Four phases — always document which one you are doing

```
IDENTIFICATION → SCREENING → ELIGIBILITY → INCLUSION
```

### 1. Identification (protocol BEFORE searching)

- Define the research question (e.g. a PICO/PICo framework).
- Record the **search string** verbatim + databases (Scopus, WoS…) + search date.
- Log the number of records found per database; deduplication with counts.

### 2. Screening

- Explicit **inclusion/exclusion criteria set IN ADVANCE** (year, language,
  study type, quartile, domain) — not ad hoc during reading.
- Title/abstract screening; every exclusion with a reason (a category suffices).

### 3. Eligibility (full-text)

- Full-text assessment of the remainder; exclusions logged individually with a
  reason ("does not measure X", "missing data Y").
- Quality: quartile, citation count, methodological rigor.

### 4. Inclusion

- Final set → data extraction into a table (author, year, method, sample,
  findings, limitations).
- Numbers for the **flow diagram**: identified → deduplicated → screened →
  excluded (n + reasons) → full-text → excluded (n + reasons) → included.

## Claude's obligations in every review

1. Before searching: write a mini-protocol (question, strings, criteria) and
   have it approved.
2. Maintain a **search log** as you go (database, string, date, counts) — into
   the vault/project, not just the conversation.
3. For every included source: full ISO 690 Harvard citation + DOI immediately,
   not "I'll add it later".
4. Distinguish a systematic review (full PRISMA) from a scoping/orientation
   search (simplified log) — but ALWAYS log strings and criteria.
5. At the end: a table of included studies + numbers for the flow diagram.

## Anti-patterns (forbidden)

- Citing from a secondary source without verifying the primary one.
- Mixing results from different search strings without distinguishing them.
- Excluding sources without a recorded reason.
- Stating "studies show…" without a specific citation.
