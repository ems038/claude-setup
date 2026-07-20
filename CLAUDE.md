# claude-setup — onboarding instrukce

Jsi v setup repu. Když uživatel požádá o setup („proveď setup", „setup",
„nastav mě"), veď ho následujícím rozhovorem. Používej AskUserQuestion
(multiselect kde dává smysl), po každém kroku proveď akce hned — neodkládej.
Referenční mapa repa: `claude-setup.md`. Nikdy neinstaluj nic, co si
uživatel nevybral. Existující soubory uživatele nepřepisuj bez dotazu.

## Krok 0 — systém

Zjisti OS. Nabídni doinstalování balíků: macOS → `brew bundle --file=packages/Brewfile`,
Linux → `bash packages/packages-linux.sh` (ptá se po skupinách sám).

## Krok 1 — profil

Zeptej se: **standardní Claude Code**, nebo **power architektura**?

- `profiles/standard.md` — čistý Claude Code, minimální pravidla
- `profiles/power.md` — Obsidian-for-Claude (globální + repo vaulty),
  graphify, caveman režim, memory indexy, review pipeline

Vybraný profil = základ pro `~/.claude/CLAUDE.md` uživatele (krok 4).

## Krok 2 — pluginy

Nabídni multiselect podle profilu (popisy: `claude-setup.md` § Pluginy).
Standard → doporuč: context7, code-review, superpowers.
Power → navíc: claude-obsidian, caveman, code-simplifier, claude-md-management.
Instaluj: `claude plugin marketplace add <mp>` + `claude plugin install <p>@<mp>`.

## Krok 3 — MCP servery

Katalog s popisy a klíči: `mcps/README.md`. Nabídni multiselect
(all/none/jednotlivě). Vybrané mergni z `mcps/mcp-servers.json` do
`~/.claude.json` (jq, zachovej existující obsah). **Cesty s `~` v args
(obsidian-vault, research-hub) nahraď absolutní cestou uživatele** —
MCP servery tildu neexpandují. Na konci vypiš, které `REPLACE_ME` klíče
má uživatel doplnit a kde.

## Krok 4 — personalizace

Zeptej se na: jméno/oslovení, jazyk odpovědí, vlastní obecná pravidla
(commit styl, tón, cokoliv). Z profilu + odpovědí VYGENERUJ
`~/.claude/CLAUDE.md`. Pokud existuje, nabídni merge, ne přepis.
Zkopíruj `claude/commands/`, `claude/skills/` do `~/.claude/`;
`claude/settings.template.json` → `~/.claude/settings.json` (jen pokud neexistuje).

### Krok 4b — status bar (bottom bar)

Zeptej se: „Chceš custom status bar dole v terminálu?" Pokud ano, nabídni
**multiselect prvků** (AskUserQuestion, multiSelect):

| Prvek | Conf klíč | Popis |
|---|---|---|
| model | SHOW_MODEL | název aktivního modelu |
| context | SHOW_CONTEXT | progress bar kontextového okna + % + tokeny |
| rate limity | SHOW_RATELIMITS | reálné 5h/7d limity z Anthropic API s časem resetu |
| cena | SHOW_COST | útrata session v USD |
| session timer | SHOW_TIMER | délka běhu session (⏱ 1h23m) |
| git | SHOW_GIT | 2. řádek: složka + aktuální branch |

Dále se zeptej na **styl barů** (BAR_STYLE): `blocks` █████░░░░░ (default),
`smooth` ███▋░░ (jemnější), `dots` ●●●○○, `circle` ◔/◑/◕ (kompaktní kruhový
indikátor). Barvy přebírají ANSI theme terminálu uživatele automaticky.

Pak: zkopíruj `claude/statusline.sh` → `~/.claude/statusline.sh` (chmod +x),
vygeneruj `~/.claude/statusline.conf` (jen odškrtnuté=1, ostatní=0, + BAR_STYLE) a
v `~/.claude/settings.json` nastav
`"statusLine": {"type": "command", "command": "~/.claude/statusline.sh"}`.
Pokud nechce bar, statusLine do settings nedávej.

## Krok 5 — LaTeX (volitelný pack)

„Píšeš dokumenty/texty v LaTeXu?" → ano: instaluj dle `packs/latex/install.md`
(per OS) a přidej pravidla z `packs/latex/rules.md` do uživatelova CLAUDE.md.

## Krok 6 — Academic (volitelný pack)

„Chceš akademický balíček (profesionální akademický tón + research dle
PRISMA 2020)?" → ano: přidej `packs/academic/rules.md` + `packs/academic/prisma.md`
do uživatelova CLAUDE.md (sekcí, ne celé soubory — odkazuj na ně).
Pokud píše disertaci/teze/autoreferát, nabídni i `packs/academic/thesis-structure.md`
(závazná struktura dle ČSN ISO 7144/690/214; pro jinou univerzitu upravit).
Doporuč MCP: semantic-scholar, research-hub, notebooklm (pokud nevybral v kroku 3).

## Krok 7 — context management (jen power profil)

Podle `packs/context-management/`: nabídni založení globálního vaultu
(`~/vault`, plugin claude-obsidian → „set up wiki"), vysvětli repo vaulty
a graphify. Pokud uživatel chce, přidej do jeho CLAUDE.md memory pravidla
z `profiles/power.md` § Memory.

## Krok 8 — shrnutí

Vypiš: co je nainstalované, co zbývá ručně (přihlášení, API klíče, vault),
a kde je dokumentace. Ověř funkčnost: `claude plugin list`, obsah
`~/.claude.json`, existence `~/.claude/CLAUDE.md`.
