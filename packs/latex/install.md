# LaTeX — toolchain a nastavení

Setup pro psaní akademických textů (dizertace, články, smlouvy) s Claude.

## Instalace

**macOS:** `brew install --cask mactex` (plná distribuce — obsahuje vše níže
včetně `latexmk` a `biber`). Menší varianta: `mactex-no-gui`.

**Linux (Debian/Ubuntu):**
```bash
sudo apt install texlive-latex-base texlive-latex-extra texlive-latex-recommended \
  texlive-fonts-recommended texlive-fonts-extra texlive-bibtex-extra \
  texlive-lang-european texlive-xetex texlive-luatex texlive-pictures biber
```

## Enginy — kdy který

| Engine | Použití |
|---|---|
| `pdflatex` | výchozí, nejrychlejší; stačí pro běžné dokumenty |
| `xelatex` | systémové fonty + plné UTF-8 (čeština, korejština…) — doporučeno pro vícejazyčné texty |
| `lualatex` | jako xelatex + Lua skriptování; některé moderní šablony ho vyžadují |

Bibliografie: **biblatex + biber** (ne starý bibtex).

## Kompilace

```bash
latexmk -xelatex -interaction=nonstopmode -halt-on-error main.tex   # vše vyřeší sám (reruns, biber)
latexmk -c                                                          # úklid pomocných souborů
```

## Práce s Claude nad LaTeXem

- Claude umí číst i psát `.tex` přímo — drž kapitoly v samostatných souborech
  (`chapters/01-intro.tex`…), main.tex jen `\input`uje; menší diffy, lepší kontext
- Chybové logy: vlož jen relevantní část `main.log` (od prvního `!`)
- `.gitignore` pro LaTeX: `*.aux *.bbl *.bcf *.blg *.fdb_latexmk *.fls *.log
  *.out *.run.xml *.synctex.gz *.toc *.lof *.lot`
- Velká binární data (obrázky generované ze skriptů, datasety) drž mimo git —
  viz vzor HuggingFace dataset v hlavním README
