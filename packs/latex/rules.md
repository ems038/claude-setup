# LaTeX pack — rules for working with .tex

Section for `~/.claude/CLAUDE.md`. Toolchain installation: `install.md`.

## Project structure

- Keep chapters in separate files (`chapters/01-intro.tex`…), with `main.tex`
  holding just the preamble + `\input` — small diffs, better context for Claude.
- Put assets in `figures/` (vector PDF preferred), script-generated tables
  in `tables/` with the generating script alongside.

## Compilation

- Always use `latexmk` (handles reruns + biber itself):
  `latexmk -xelatex -interaction=nonstopmode -halt-on-error main.tex`
- Multilingual texts (Czech, diacritics, CJK): **xelatex/lualatex**, not pdflatex.
- Bibliography: **biblatex + biber**, not bibtex.

## Rules for Claude

- On a compilation error, read `main.log` from the first `!` — don't quote the whole log.
- Don't introduce new packages without reason; respect the preamble and template
  (don't change university templates unless asked).
- Typography: `~` before single-letter prepositions (Czech), `--` for
  ranges, `\,` in units.
- `.gitignore`: `*.aux *.bbl *.bcf *.blg *.fdb_latexmk *.fls *.log *.out
  *.run.xml *.synctex.gz *.toc *.lof *.lot`
- Commit PDF output only for releases/submissions, not every build.
