# Profil: standard

Minimální pravidla pro čistý Claude Code. Základ pro `~/.claude/CLAUDE.md`.

## Pravidla

- Odpovídej stručně a věcně; technické termíny přesně.
- Commity: Conventional Commits (`feat|fix|docs|chore…`), imperativ,
  subject ≤50 znaků, žádná AI atribuce.
- Před `git push` zkontroluj diff na secrets (.env, klíče, hesla, tokeny).
- Soubory >50 MB nepatří do gitu — navrhni alternativu (HF dataset, cloud).
- Nepushuj na main/master bez explicitního pokynu; nikdy force-push bez vyžádání.
- Destruktivní operace (rm, drop, reset --hard) — vždy potvrzení předem.

## Doporučené pluginy

context7 (aktuální docs knihoven), code-review, superpowers (workflow disciplína).
