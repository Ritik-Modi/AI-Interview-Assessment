# Design direction: "Paper Lab" (light, playful, vibrant)

Status: proposal for Ritik (17 Dec 2026). Nothing in `app/` changed yet.
Live mock-up: [moodboard.html](./moodboard.html) (open in a browser) and [moodboard.png](./moodboard.png).
Reference screenshots: [shots/](./shots/) (`*-hero.png` = first screen, `*-full.png` = whole page).

## 1. What each reference gives us

| Site                     | What to take                                                                                                                                                                                                                                                                                                                                                                                        | What to skip                                                                                                                                                                               |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Your dot-grid screenshot | Canvas pattern. Light version: paper `#FAF8F3` with `#D8D2C4` dots, 1.1px, 22px grid.                                                                                                                                                                                                                                                                                                               | Dark base.                                                                                                                                                                                 |
| labs.chaicode.com        | Page structure for an interview-prep product: pill badge over a huge headline, two CTAs, then a big interactive product preview, a stats strip (81 labs / 1,773 chapters), 4-column "how it works" cards, X-style testimonials, 3 pricing cards with INR per-day prices. Highlighted words in headings (`with Mock interviews`). Pixel "campus map" as the hub for all areas. Manrope + Geist Mono. | Dark theme. The pixel map is costly art; treat it as a later idea. **ChaiCode is also a direct competitor** (mock interviews + DSA + LLD + aptitude), so we borrow patterns, not the look. |
| jellykit.site            | Warm off-white base (`#F7F5F0`), ink text `#2A2723`, one pastel colour per category on icon tiles and in the sidebar with counts, yellow highlighter on a word (`browser.`), chunky ink buttons, `⌘K` search, kbd chips, "nothing leaves this device" trust line. Dense left sidebar for the app shell.                                                                                             | Sponsor grid.                                                                                                                                                                              |
| gumroad.com              | Vibrant neo-brutalist accents: 2px ink borders, hard offset shadow, hot pink.                                                                                                                                                                                                                                                                                                                       | Using it everywhere. We keep it to the main CTA and stickers.                                                                                                                              |
| brilliant.org            | Calm light learning UI, interactive lesson cards in the hero, green primary for "go".                                                                                                                                                                                                                                                                                                               | Serif headings.                                                                                                                                                                            |
| codedex.io               | Gamified coding journey, pixel art, yellow CTA.                                                                                                                                                                                                                                                                                                                                                     | Dark night scene.                                                                                                                                                                          |
| duolingo.com             | Streaks, mascots, chunky rounded buttons, celebration moments.                                                                                                                                                                                                                                                                                                                                      | Childish tone for a placement-age audience.                                                                                                                                                |
| excalidraw / tldraw      | Calm light canvas for the future system design whiteboard (T35).                                                                                                                                                                                                                                                                                                                                    | —                                                                                                                                                                                          |

## 2. The recommended direction

Jellykit's warm paper and category colours + ChaiCode's page structure + a small dose of Gumroad pop.

- **Canvas:** paper `#FAF8F3` with the dot grid. Only the page background gets the dots. Cards are solid white so text never sits on the pattern.
- **Ink:** `#1F1C18` text, borders on icon tiles, primary button.
- **Category colours** (bright + soft tint): DSA pink `#FF7AC6`, Voice/AI blue `#5B7CFF`, LLD violet `#9B6BFF`, SQL/DB teal `#2EC4B6`, Frontend orange `#FF8A3D`, streak/success lime `#B8F25A`, CTA/highlight yellow `#FFD84D`.
- **Type:** Bricolage Grotesque (headings, big numbers), Inter (UI), JetBrains Mono (code). All Google Fonts via `next/font`.
- **Shape:** radius 8 / 14 / 20, soft shadow on cards, hard `3px 3px 0 ink` shadow on the one main CTA per screen and on stickers.
- **Motion:** button press moves 2px into its shadow; orb breathes while the AI talks; confetti only on a passed submission or a finished interview.

Two alternatives if you want a different feel:

- **B. Sticker Pop:** Gumroad-style everywhere (ink borders on every card, pink and yellow blocks). Louder and more memorable, tiring in a 30-minute session.
- **C. Pixel Campus:** ChaiCode/Codedex pixel-art map as the dashboard. Most fun, needs a pixel artist and looks close to ChaiCode.

## 3. Tokens: how to switch the current design system

The current DS (`app/src/styles/tokens/colors.css`) is "dark glass". Keep the **token names** and change the **values**, so existing components follow without edits:

| Token                                                         | Now                | Paper Lab                                               |
| ------------------------------------------------------------- | ------------------ | ------------------------------------------------------- |
| `--bg`                                                        | `#09090b`          | `#faf8f3` + dot-grid `background-image` on `body`       |
| `--bg-raise` / `--surface-card`                               | translucent white  | `#ffffff`                                               |
| `--bg-sunken`                                                 | `#060608`          | `#f3f0e8` (code wells, inputs)                          |
| `--stroke-soft` / `--stroke` / `--stroke-strong`              | white alphas       | `#e6e1d6` / `#d8d2c4` / `#1f1c18`                       |
| `--foreground` / `--muted-foreground` / `--subtle-foreground` | light greys        | `#1f1c18` / `#4d4943` / `#8a857b`                       |
| `--primary` / `--primary-foreground`                          | white / near-black | `#1f1c18` / `#ffffff`                                   |
| `--accent-*`                                                  | blue, violet, cyan | the category colours above, each with a `-soft` tint    |
| new                                                           | —                  | `--shadow-soft`, `--shadow-pop`, `--highlight` (yellow) |

Put the dark values under `[data-theme="dark"]` so a dark mode stays possible later. Monaco switches to a light theme (`vs` customised to the token colours).

## 4. Components

Existing DS folders stay: `brand`, `core`, `data`, `feedback`, `forms`, `navigation`. Convert each `.jsx` to `.tsx` when restyling (task rule).

**Foundations (core)**

- `Button`: `primary` (ink), `pop` (yellow + hard shadow, one per screen), `ghost`, `danger`; sizes sm/md/lg; `kbd` slot for shortcuts.
- `Card`: `plain` (white, soft shadow), `tinted` (category soft colour), `sticker` prop for a rotated "NEW" tag.
- `IconTile`: 44px rounded square, ink border, category tint. Used on every practice card and sidebar item.
- `Badge` / `Pill`: neutral, category, status (pass/warn/fail), difficulty (Easy/Medium/Hard or a Codeforces rating).
- `Kbd`, `Highlight` (yellow marker on words), `Avatar`, `Logo`.

**Navigation**

- `MarketingNav`: floating pill bar (logo, links, `⌘K` search, Start free).
- `AppShell`: Jellykit-style left sidebar (Home, Practice areas with category tiles and counts, History, Plan, Credits) + top bar (breadcrumb, `⌘K`, streak, avatar). Collapses to a bottom tab bar at 360px.
- `CommandMenu` (`⌘K`): search problems, start an interview, jump to a report.

**Data**

- `StatCard` (big Bricolage number + label), `ReadinessMeter` (yellow→lime bar), `StreakBadge`, `ScoreBadge`, `SkillChip` (weak spots), `SkillMap` (grid of skills coloured by mastery, T17), `RubricBar` (score per rubric dimension with "see turn" links, T8), `Heatmap` (practice days).

**Feedback**

- `Orb` (conic gradient, states: idle, listening, thinking, speaking), `Toast`, `Skeleton`, `EmptyState` (small illustration + one action), `Confetti` (on pass / finish only), `ConsentNotice` (mic, recording, DPDP, T27).

**Forms**

- `Input`, `Textarea`, `Select`, `SegmentedControl` (language, round type), `FileDrop` (resume upload, Jellykit "drop anything" style with "stays private" line), `Stepper` (onboarding).

**Feature components (live in the feature folder, built from the DS)**

- Interview: `InterviewStage` (pastel stage + Orb + timer pill + mic/pause/end), `TranscriptTurn` (AI = grey bubble, you = yellow bubble), `RoundProgress` ("Round 2 of 4 · Project deep-dive").
- Coding: `ProblemPanel`, `EditorPane` (Monaco light), `RunBar` (Run / Submit, `⌘↵`), `TestChips` (✓/✕ per test), `HintDrawer` ("hint 1 of 3"), `DesktopOnlyNotice`.
- Problem bank: `ProblemRow` (difficulty, title, source line, tags, `Solve` or `Solve on LeetCode ↗`). Linked rows never show statement text (D7). Source attribution line on every row.
- Plan: `TodayCard` (today's drill + review + interview), `PlanTimeline`, `JDMatchCard` (T22).
- Billing: `CreditMeter`, `PricingCard` (INR, per-day price like ChaiCode's "about ₹22 a day").

## 5. Screens and the components they use

| Screen (route)                        | Layout                                                                                                                                                                                             | Main components                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Landing (`/`)                         | ChaiCode order: pill → headline with highlight → 2 CTAs → interactive product preview (interview room mock) → stats strip → 4 "how it works" cards → practice areas → testimonials → pricing → FAQ | MarketingNav, Highlight, Button pop, InterviewStage (demo), StatCard, Card, PricingCard |
| Onboarding (T21)                      | Centered stepper on dot grid                                                                                                                                                                       | Stepper, SegmentedControl (track), FileDrop (resume), Select (target date)              |
| Dashboard (`/dashboard`)              | AppShell; top row TodayCard + ReadinessMeter + StreakBadge; then practice-area cards; then weak spots and recent reports                                                                           | IconTile cards, SkillChip, StatCard, Heatmap                                            |
| Interview setup (`/interview`)        | Card with round type, role, resume picked; mic check                                                                                                                                               | SegmentedControl, ConsentNotice, Button pop                                             |
| Interview room (`/interview/session`) | Stage left, transcript right; stacked on mobile                                                                                                                                                    | InterviewStage, Orb, TranscriptTurn, RoundProgress                                      |
| Report (`/interview/[id]/feedback`)   | Score hero, rubric bars with cited turns, "practise next" list                                                                                                                                     | ScoreBadge, RubricBar, TranscriptTurn (cited), ProblemRow                               |
| Coding list (`/coding`)               | Filters + problem table                                                                                                                                                                            | Pill filters, ProblemRow                                                                |
| Coding session (`/coding/session`)    | 3 panes: problem / editor / tests; desktop only                                                                                                                                                    | ProblemPanel, EditorPane, RunBar, TestChips, HintDrawer                                 |
| History (`/history`)                  | Timeline list of sessions                                                                                                                                                                          | Card, ScoreBadge, Badge                                                                 |
| Skill map + plan (T17, T20)           | Grid map + timeline                                                                                                                                                                                | SkillMap, PlanTimeline                                                                  |
| Pricing / credits (T25)               | 3 pricing cards                                                                                                                                                                                    | PricingCard, CreditMeter                                                                |

## 6. Suggested order

1. Swap token values + dot-grid body + fonts (one PR; whole app goes light).
2. Restyle `Button`, `Card`, `Badge/Pill`, add `IconTile`, `Kbd`, `Highlight`.
3. `AppShell` + dashboard.
4. Interview room + Orb light version.
5. Coding session (Monaco light theme) and `ProblemRow`.
6. Landing page last (T28), when the product screens exist to show in the preview.

## 7. Libraries (checked 17 Dec 2026)

Base: Tailwind 4 is already installed. No shadcn yet.

| Need                 | Library                                                        | License    | Note                                                                                                                        |
| -------------------- | -------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| Component base       | shadcn/ui (+ Radix)                                            | MIT        | Source copied into the repo, so we restyle it with Paper Lab tokens. LiveKit and ElevenLabs registries need it.             |
| Animation            | Motion (`motion/react`)                                        | MIT        | Button press, card hover, page and list transitions.                                                                        |
| Icons                | Phosphor Icons (duotone suits the playful look) or Lucide      | MIT / ISC  | Pick one.                                                                                                                   |
| Animated extras      | Magic UI                                                       | MIT        | Number ticker, marquee, shimmer button, confetti.                                                                           |
| Toasts, ⌘K, drawers  | Sonner, cmdk, Vaul                                             | MIT        | All are what shadcn uses.                                                                                                   |
| Charts               | Recharts (via shadcn charts)                                   | MIT        | Readiness and rubric charts.                                                                                                |
| Celebration          | canvas-confetti                                                | ISC        | Passed submission, finished interview.                                                                                      |
| Shader backgrounds   | Paper Shaders (`@paper-design/shaders-react`)                  | Apache-2.0 | Mesh gradients for the hero and the interview stage.                                                                        |
| Avoid or check first | React Bits (MIT + Commons Clause), Aceternity UI (own licence) | —          | Both allow use inside our app. Neither lets us redistribute the components themselves. Fine for us, but keep their notices. |

### Voice orb

| Option                                           | License     | Fit                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ElevenLabs UI `Orb`** (recommended)            | MIT         | WebGL orb (three.js + react-three-fiber). `agentState`: `listening` / `thinking` / `talking` / null, two `colors`, and it reacts to input and output volume through `getInputVolume` / `getOutputVolume`. Load it with `next/dynamic` on the session page only. It fetches a Perlin-noise texture from the ElevenLabs CDN, so copy that file into `public/` and point it there (privacy and CSP). |
| **LiveKit Agents UI `AgentAudioVisualizerAura`** | Apache-2.0  | Built for LiveKit, which we already use for voice (D4), so it reads the agent's state and audio track directly. Also ships Bar, Radial and Wave visualizers, a control bar and a transcript. Lighter, good as the mobile or low-power version.                                                                                                                                                    |
| Paper Shaders (mesh gradient in a circle mask)   | Apache-2.0  | No dependencies. Good if we want our own look, but we wire up the volume reactions ourselves.                                                                                                                                                                                                                                                                                                     |
| Rive (`@rive-app/react-canvas`)                  | MIT runtime | Best for a mascot-style orb with eyes and moods, made in Rive's editor. Needs design time.                                                                                                                                                                                                                                                                                                        |
| Current CSS `Orb`                                | ours        | Keep it as the `prefers-reduced-motion` and no-WebGL fallback.                                                                                                                                                                                                                                                                                                                                    |

## 8. Draft pages (prototype, 18 Dec 2026)

Branch `prototype/paper-lab`, worktree `~/code/ai-interview-design`. Run `pnpm dev`, open `http://localhost:3000/prototype`. Use the dark pill at the bottom right (or ← / →) to step through all 10 drafts. Mock data only, no auth. The `/prototype` layout returns 404 in production builds.

Screenshots: [drafts/](./drafts/) (`*-desktop.png` at 1440 px, `*-phone.png` at 390 px, `00-overview-*.png` contact sheets).

What the branch adds:

- shadcn/ui (in `app/src/components/ui`), Motion, Phosphor Icons, Magic UI (number ticker, marquee, shimmer button, shiny text, border beam), Sonner, cmdk, Vaul, Recharts, canvas-confetti, Paper Shaders, three + react-three-fiber + drei for the ElevenLabs Orb.
- ElevenLabs Orb copied into `app/src/components/ui/orb.tsx` with its noise texture self-hosted at `public/perlin-noise.png`.
- `app/globals.css`: the old `* { margin: 0; padding: 0 }` reset moved into `@layer base`. Unlayered, it overrode every Tailwind padding/margin utility. Merging this changes spacing on any current page that relies on Tailwind `p-*`/`m-*` classes, so check those pages when folding in.

Before folding into main: pick changes per page, rewrite the winners properly (real data, tests), and keep the prototype code on this branch.
