# Design & Frontend pack — rules

Section for `~/.claude/CLAUDE.md`. Skill sources and update commands: `install.md`.

## Default stack (web apps)

**React + TypeScript + Tailwind CSS.** Vite for SPAs, Next.js when SSR/routing needed.
Animations: **GSAP** (primary) + Lenis for smooth scrolling. No CSS framework mixing.

## Skill routing — which skill when (binding)

| Task | Skill / tool | Role |
|---|---|---|
| Any frontend build | `ui-ux-pro-max` plugin | FIRST: research — styles, palettes, font pairings, UX guidelines, GSAP presets |
| Design direction + build | `impeccable` plugin (`/impeccable craft`, `audit`, `critique`, `polish`) | PRIMARY design workflow; its 41 lint rules catch AI-slop |
| Landing pages, portfolios, redesigns | `taste` skill | Quick anti-slop pass when full Impeccable flow is overkill |
| Any UI motion/animation | `design-motion-principles` skill | Before writing animation code; audit mode for existing motion |
| Any prose output (docs, articles, UX copy) | `humanizer` skill | ALWAYS run on final drafts; has dedicated CZ/SK section |
| Clone/reference a site's design | design-md-chrome extension (`~/projects/tools/design-md-chrome`) | Extract DESIGN.md from any site → feed to Impeccable/Stitch |
| Design examples / design systems | `stitch` MCP | used by the `designer` agent |
| Rendered video (promo, explainer, social, data-driven) | Remotion skills (`remotion-dev/skills`) via `motion-designer` agent | install: `agent-governance/install.md` step 5 |
| Quick video clip / prototype from HTML | HyperFrames skills (`heygen-com/hyperframes`) via `motion-designer` | HTML + GSAP timeline; encode with `encode-web-video.sh` (ffmpeg) |

Motion precedence: live web/app motion (hero, micro-interactions, transitions) = design-motion-principles
+ the project's animation library — never HyperFrames/Remotion, even though the `hyperframes` skill
claims to be the mandatory entry point for any animation. HyperFrames/Remotion only for rendered
video or decks (MP4/WebM, slideshow). Choice per motion-designer agent: Remotion = explainer, promo,
release, social, data-driven/templated; HyperFrames = quick one-off clip or HTML prototype, slideshow, captions.
Install: `bunx skills add remotion-dev/skills -g -a claude-code -s '*' -y` (same for `heygen-com/hyperframes`).

Order on a full build: **ui-ux-pro-max (research) → impeccable (direction + build) →
design-motion-principles (motion) → /impeccable audit (verify) → humanizer (copy)**.
Skills complement each other — ui-ux-pro-max is a database, impeccable is a workflow,
taste is a shortcut. Never run taste and impeccable on the same component simultaneously.

## Design references (binding, ALL repos and website design)

Before setting a design direction (`/impeccable craft`, `taste`, hero/landing work, redesign)
browse the relevant galleries below and name 2–4 concrete references in the direction —
never design from defaults alone. Extract a chosen site via design-md-chrome → DESIGN.md.

| Source | What for |
|---|---|
| **godly.design** — https://godly.design | curated gallery of top web/app/UI work — layout, typography, hero direction |
| **transitions.dev** — https://transitions.dev | UI transitions catalogue (made for AI agents) — page/element transition patterns |
| **animos.app** — https://animos.app | motion templates for design showcases — export MP4/WebM mockups and promo motion |
| **deck.gallery** — https://deck.gallery | curated presentation decks — slides, keynotes, brand guidelines |
| **21st.dev** — https://21st.dev | 12k+ React + Tailwind components/templates, one-command install (Magic MCP for agents) |
| **Sketchfab** — https://sketchfab.com | 3D models for hero/scenes — check licence (CC-BY etc.) before use |

Rules:
- References inspire, they are not copied 1:1; components from 21st.dev still go through
  Atomic Design placement and the library registry below.
- **One breakdown note per reference** in the global vault
  (`wiki/domains/design-references/<slug>.md`, template `packs/design-frontend/templates/design-reference.md`):
  what to take, tokens, motion timings, why it works, what not to copy. Reuse an existing note
  (add the project under "Used in"), create a missing one during research. The direction names
  2–4 breakdown notes, not just galleries — taste accumulates across projects.
- Record chosen references per project (project vault / `DESIGN.md`), with the reason and links to the breakdowns.
- New sources: add them here and to vault [[domains/design-references]] in the same change.

## Component architecture — Atomic Design (binding, ALL repos and projects)

Every UI codebase (any framework) is structured by Brad Frost's Atomic Design.
No exceptions per project; deviations only on Matej's explicit instruction.

| Level | What | May import | Data / side effects |
|---|---|---|---|
| `atoms/` | smallest primitives — Button, Icon, Label, Input, StatusDot, Sparkline | nothing from components (tokens + utils only) | none — pure, props-driven |
| `molecules/` | small groups of atoms with one job — MetricValue, SkillTile, TaskItem | atoms | none |
| `organisms/` | distinct UI sections — TopBar, VitalsPanel, WorkflowGrid | atoms, molecules | none — data arrives via props |
| `templates/` | page layouts with named slots, no real content | organisms and below | none |
| `pages/` (routes) | template + real data | anything | ONLY here: data fetching, stores, side effects |

Rules:
- Folder layout `src/components/{atoms,molecules,organisms,templates}/` + `src/pages/`;
  one folder per component (`Name.tsx`, `Name.test.tsx`, `index.ts`).
- Imports go strictly downward — enforce with lint (`eslint-plugin-boundaries` or
  equivalent `no-restricted-imports`); an upward import is a build error, not a nit.
- Styling only through design tokens; no raw colors/spacing in any level.
- Tests per level: atoms/molecules render + a11y, organisms interaction, pages integration.
- Image-to-code / reference screenshots: decompose into an atomic inventory
  (atoms → pages) BEFORE writing code; build bottom-up.

## Frontend library registry (binding — check before adding any UI dependency)

### UI component libraries (pick ONE primary per project)
- **HeroUI** — https://github.com/heroui-inc/heroui — full React component suite on Tailwind (ex-NextUI)
- **Headless UI** — https://github.com/tailwindlabs/headlessui — unstyled accessible primitives (Tailwind-native)
- **Magic UI** — https://github.com/magicuidesign/magicui — animated marketing/landing components
- **Animate UI** — https://github.com/imskyleen/animate-ui — animated component distribution
- **React Bits** — https://github.com/DavidHDev/react-bits — animated/interactive React snippets

### Animation & scroll
- **GSAP** — https://github.com/greensock/GSAP — primary animation engine (all plugins free)
- **Lenis** — https://github.com/darkroomengineering/lenis — smooth scrolling

### 3D, shaders, visual effects
- **Paper Shaders** — https://github.com/paper-design/shaders — shaders, backgrounds, image effects (zero-dep, React)
- **Spline** — https://spline.design + https://github.com/splinetool/react-spline — 3D scenes, interactive embeds (incl. Spline UI assets)

Rules:
- Before reaching for any other UI library, justify why the registry doesn't cover it.
- Component library choice is per-project (document in repo vault); GSAP + Lenis are default-on for marketing/portfolio sites, opt-in for dashboards.
- Respect `prefers-reduced-motion` always; design-motion-principles skill enforces this.
- Docs lookups for these libraries: context7 MCP first, web second.
