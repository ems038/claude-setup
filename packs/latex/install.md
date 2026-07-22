# LaTeX — toolchain and setup

Setup for writing academic texts (dissertations, articles, contracts) with Claude.

## Installation

**macOS:** `brew install --cask mactex` (full distribution — includes everything
below, including `latexmk` and `biber`). Smaller variant: `mactex-no-gui`.

**Linux (Debian/Ubuntu):**
```bash
sudo apt install texlive-latex-base texlive-latex-extra texlive-latex-recommended \
  texlive-fonts-recommended texlive-fonts-extra texlive-bibtex-extra \
  texlive-lang-european texlive-xetex texlive-luatex texlive-pictures biber
```

## Engines — which one when

| Engine | Use |
|---|---|
| `pdflatex` | default, fastest; fine for ordinary documents |
| `xelatex` | system fonts + full UTF-8 (Czech, Korean…) — recommended for multilingual texts |
| `lualatex` | like xelatex + Lua scripting; some modern templates require it |

Bibliography: **biblatex + biber** (not the old bibtex).

## Compilation

```bash
latexmk -xelatex -interaction=nonstopmode -halt-on-error main.tex   # resolves everything itself (reruns, biber)
latexmk -c                                                          # clean up auxiliary files
```

## Working with Claude on LaTeX

- Claude can read and write `.tex` directly — keep chapters in separate files
  (`chapters/01-intro.tex`…), with main.tex just `\input`-ing them; smaller diffs, better context
- Error logs: paste only the relevant part of `main.log` (from the first `!`)
- `.gitignore` for LaTeX: `*.aux *.bbl *.bcf *.blg *.fdb_latexmk *.fls *.log
  *.out *.run.xml *.synctex.gz *.toc *.lof *.lot`
- Keep large binary data (images generated from scripts, datasets) out of git —
  see the HuggingFace dataset pattern in the main README
