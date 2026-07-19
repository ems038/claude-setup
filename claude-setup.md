# claude-setup — referenční mapa

Jak setup funguje: `runme.sh` nainstaluje jen základ + Claude Code (latest)
a spustí `claude`. **Zbytek setupu vede Claude sám** jako rozhovor podle
`CLAUDE.md` (root) — profily, pluginy, MCP, personalizace, packy.

## FLOW

```
./runme.sh
   └── prerekvizity (git, jq, node) + Claude Code CLI → spustí claude
        └── Claude (dle CLAUDE.md) se ptá:
            0. doinstalovat balíky? (packages/Brewfile | packages-linux.sh)
            1. PROFIL: standard × power (Obsidian+graphify+caveman)
            2. PLUGINY: multiselect s popisy
            3. MCP: multiselect s popisy + klíči → merge do ~/.claude.json
            4. PERSONALIZACE: jméno, jazyk, pravidla → generuje ~/.claude/CLAUDE.md
            5. LATEX pack? (install + pravidla)
            6. ACADEMIC pack? (tón + PRISMA)
            7. context management (power): vault ~/vault + repo vaulty
            8. shrnutí + verifikace
```

## Mapa repa

| Cesta | Obsah |
|---|---|
| `runme.sh` | bootstrap: základ + Claude Code, pak předá řízení Claudovi |
| `CLAUDE.md` | onboarding instrukce pro Clauda (interview, krok za krokem) |
| `packages/Brewfile` | macOS balíky, latest verze |
| `packages/packages-linux.sh` | Debian/Ubuntu ekvivalent, ptá se po skupinách |
| `profiles/standard.md` | minimální pravidla — základ uživatelova CLAUDE.md |
| `profiles/power.md` | plná architektura: vaulty+indexy, graphify, caveman, review pipeline, pravidla pro agenty |
| `mcps/README.md` | katalog 16 MCP: popis + potřebné klíče |
| `mcps/mcp-servers.json` | sanitizované configy (REPLACE_ME) |
| `packs/latex/` | install.md (per OS) + rules.md (pravidla .tex práce) |
| `packs/academic/` | rules.md (akademický tón, ISO 690, Q1/Q2 zdroje) + prisma.md (PRISMA 2020) + thesis-structure.md (struktura disertace/tezí/autoreferátu dle ČSN ISO 7144/690/214) |
| `packs/context-management/` | obsidian.md (vault struktura) + graphify.md |
| `claude/` | settings.template.json, statusline.sh, commands/, skills/graphify |
| `private/` | osobní věci autora — před forkem/zveřejněním smazat |

## Pluginy (pro krok 2 interview)

| Plugin | Marketplace | Popis |
|---|---|---|
| context7 | claude-plugins-official | aktuální dokumentace knihoven místo zastaralé paměti modelu |
| code-review | claude-plugins-official | /code-review diff/PR — bugy, zjednodušení |
| github | claude-plugins-official | PR/issues integrace |
| superpowers | claude-plugins-official | workflow disciplína: brainstorming, TDD, plány, verifikace |
| frontend-design | claude-plugins-official | kvalitnější frontend výstupy |
| security-guidance | claude-plugins-official | bezpečnostní guidance |
| pyright-lsp / typescript-lsp | claude-plugins-official | language servery |
| claude-md-management | claude-plugins-official | audit a údržba CLAUDE.md |
| code-simplifier | claude-plugins-official | agent na zjednodušení kódu |
| huggingface-skills | claude-plugins-official | HF Hub: datasety, jobs, trénink |
| stripe | claude-plugins-official | Stripe integrace best practices |
| ralph-loop | claude-plugins-official | autonomní smyčka |
| claude-obsidian | AgriciDaniel/claude-obsidian | vault paměť: /save, wiki, autoresearch |
| caveman | JuliusBrussee/caveman | úsporná komunikace (~75 % méně tokenů) |

## Po setupu ručně

1. `claude` login, `gh auth login`
2. API klíče (`REPLACE_ME` v `~/.claude.json`) — setup vypíše které
3. Vault: „set up wiki" (power profil)
