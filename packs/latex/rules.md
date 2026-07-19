# LaTeX pack — pravidla pro práci s .tex

Sekce pro `~/.claude/CLAUDE.md`. Instalace toolchainu: `install.md`.

## Struktura projektu

- Kapitoly v samostatných souborech (`chapters/01-uvod.tex`…), `main.tex`
  jen preambule + `\input` — malé diffy, lepší kontext pro Clauda.
- Assets do `figures/` (vektorové PDF preferovaně), tabulky generované
  ze skriptů do `tables/` s generujícím skriptem vedle.

## Kompilace

- Vždy `latexmk` (vyřeší reruns + biber sám):
  `latexmk -xelatex -interaction=nonstopmode -halt-on-error main.tex`
- Vícejazyčné texty (čeština, diakritika, CJK): **xelatex/lualatex**, ne pdflatex.
- Bibliografie: **biblatex + biber**, ne bibtex.

## Pravidla pro Clauda

- Při chybě kompilace čti `main.log` od prvního `!` — necituj celý log.
- Nezaváděj nové balíčky bez důvodu; respektuj preambuli a šablonu
  (univerzitní šablony neměň bez vyžádání).
- Typografie: `~` před jednopísmennými předložkami (čeština), `--` pro
  rozsahy, `\,` v jednotkách.
- `.gitignore`: `*.aux *.bbl *.bcf *.blg *.fdb_latexmk *.fls *.log *.out
  *.run.xml *.synctex.gz *.toc *.lof *.lot`
- PDF výstup do gitu jen u releasů/odevzdání, ne každý build.
