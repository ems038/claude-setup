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

Order on a full build: **ui-ux-pro-max (research) → impeccable (direction + build) →
design-motion-principles (motion) → /impeccable audit (verify) → humanizer (copy)**.
Skills complement each other — ui-ux-pro-max is a database, impeccable is a workflow,
taste is a shortcut. Never run taste and impeccable on the same component simultaneously.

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
