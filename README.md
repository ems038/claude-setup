# claude-setup

Importovatelný setup **Claude Code**, kde konfiguraci vede sám Claude jako
rozhovor: profil (standard × power), pluginy, MCP servery, personalizovaná
pravidla, LaTeX a akademický balíček. Skript instaluje jen minimum — o zbytek
se s tebou domluví Claude.

## Quickstart

```bash
git clone https://github.com/ems038/claude-setup.git
cd claude-setup
./runme.sh          # nainstaluje základ + Claude Code a spustí ho
# v Claudovi: „proveď setup"
```

## Co dostaneš

- **Interview setup** — Claude se ptá (all/none/jednotlivě) a u každé volby
  vysvětlí, k čemu je; nic se neinstaluje bez souhlasu
- **2 profily**: `standard` (čistý Claude Code) × `power`
  (Obsidian-for-Claude vaulty + graphify + caveman + review pipeline)
- **Katalog 16 MCP** serverů s popisy a potřebnými klíči
- **Packy**: LaTeX toolchain + pravidla, Academic (ISO 690, Q1/Q2 zdroje,
  PRISMA 2020 research workflow), context management
- **Latest verze** všeho — žádné piny

Detailní mapa a flow: **[claude-setup.md](claude-setup.md)**

## Filozofie

1. **Vybírej, neinstaluj vše** — každý MCP/plugin stojí kontextové tokeny.
2. **Paměť mimo kontext** — vaulty s indexy, ne nekonečné sessions.
3. **Secrets mimo git** — configy mají `REPLACE_ME`, klíče jen v `~/.claude.json`.
4. **Velká data mimo git** — HuggingFace datasety, git jen kód.
5. **Stroj nesmí spadnout** — těžké procesy sekvenčně, s memory limity.

`private/` = osobní poznámky autora — při forku smazat.
