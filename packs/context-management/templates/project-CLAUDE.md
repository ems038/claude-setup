# CLAUDE.md — {{project}}

{{one-line description: co projekt je, pro koho, aktuální stav / nejbližší termín}}

## Navigace

- `{{vault}}/_index.md` — paměť projektu (MOC); schéma a pravidla ve `{{vault}}/CLAUDE.md`
  (`raw/` záznam, `wiki/` overview + architecture + decisions (ADR) + gaps, `output/` výstupy)
- `TODO.md` — tracker úkolů (stav čti odsud, ne z paměti)
- {{další klíčové soubory / složky projektu}}

## Postup práce (závazné, převzato z globálních pravidel)

- **Karpathy principles:** Think Before Coding (nejdřív plán, nejasnosti nahlas) ·
  Simplicity First · Surgical Changes · Goal-Driven Execution (ověřitelné cíle, smyčka
  ohraničená koly a rozpočtem story pointů, nikdy počtem tahů).
- **Plánování:** netriviální práce = superpowers brainstorming → writing-plans, max 10 fází,
  fáze = shipnutý modul; poslední krok každého plánu je Definition of Done.
- **Agent governance** (`~/projects/claude-setup/packs/agent-governance/rules.md`):
  `/phase-run`, hlavička běhu `.superpowers/runs/current-phase.json` se story pointy
  (Fibonacci), každý agent = vlastní background session (`agent-spawn`, worktree, `<role>-<task>`,
  přehled `agent-tmux`), agent necommituje ani nepushuje (integruje `agent-merge`),
  ralph-loop jen na Matejův pokyn, incident = pauza a dotaz.
- **TDD:** test napřed (RED → GREEN → REFACTOR); padající test opravuje implementaci.
- **Definition of Done:** cíl jako spustitelné příkazy předem → implementace + testy (TDD) →
  gate jednou na konci běhu (verify → simplifier → jeden code-reviewer; security-reviewer jen u
  citlivých změn; max 3 kola) → commit na feature větev + vault update → akceptace = merge.
- **Paměť:** projektový vault (v2; cestu ukáže `vault-doctor --path`) má kanonický layout (`claude-setup/packs/context-management/repo-vault.md`),
  vytváří ho jen `vault-scaffold` / `/new-project`. Každý zápis = index složky + `Recent`
  v `vault/_index.md` + záznam v `vault/log.md`. Rozhodnutí → `vault/wiki/decisions/ADR-NNN-*.md`
  (šablona `vault/_templates/decision-record.md`), otevřené otázky → `vault/wiki/gaps/`.
  Přesahy do jiných projektů → `~/vault` (`/save`).

## Závazné

- {{projektová pravidla: data (co nesmí do gitu/vaultu), metodika, stack, konvence}}
- Secrets jen v `.env` (vzor `.env.example`), nikdy do gitu ani vaultu.

## Příkazy

```
{{install}}    # prostředí / závislosti
{{test}}       # testy
{{lint}}       # lint / format
```
