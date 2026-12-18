# Vitacora - AI Agent Context

## Purpose

VitaCora is a personal life-management app with gamification: goals, books, kanban tasks, expenses, memories, partner date ideas, XP/levels/badges. UI is in Spanish.

## Docs (load only when needed)

| Doc | Load when |
|-----|-----------|
| `README.md` | User-facing setup, features, deployment |
| `docs/SPEC.md` | Data schema, feature modules, technical spec |
| `docs/DESIGN.md` | Design system, palette, typography |
| `docs/FEATURE_MAP.md` | Product scope, priorities, MVP/V2 roadmap |

## Technologies

- **Framework**: SvelteKit 2 + Svelte 5 (runes) + TypeScript (strict)
- **Build**: Vite 5
- **Styling**: CSS variables, Flowbite-Svelte components
- **Charts**: ApexCharts (via `@flowbite-svelte-plugins/chart`), wrapped in `PieChart.svelte`
- **Backend**: Supabase (PostgreSQL with RLS, Auth, Storage)
- **Auth session**: `@supabase/ssr` in `src/hooks.server.ts`
- **Drag & drop**: `svelte-dnd-action`
- **Photo grid**: `gridstack`; PNG export: `html2canvas`
- **Deploy**: Cloudflare Pages (`@sveltejs/adapter-cloudflare`, `wrangler.toml`)
- **MCP**: Flowbite-Svelte `findComponent`, `getComponentList`, `getComponentDoc`, `searchDocs`

## Key Files

- `src/routes/work/+page.svelte` - Kanban, Projects, Links, Skills.md
- `src/routes/goals/+page.svelte` - Vision, Books, Learning, Memories, Calendar, Successes, Rewards, Expenses
- `src/routes/dashboard/+page.svelte` - Dashboard with stats, tasks, books, charts
- `src/routes/partner/+page.svelte` - Partner connection (6-char code), date ideas
- `src/lib/services/repository.ts` - Supabase data access layer
- `src/lib/types/index.ts` - TypeScript interfaces
- `src/lib/utils/xp.ts` - XP values, level formula, badges
- `src/lib/supabase.ts` - Supabase client
- `src/lib/components/WeekPlanner.svelte` - Calendar week view
- `src/lib/components/PieChart.svelte` - Bar/Pie charts (ApexCharts)
- `src/lib/components/Sidebar.svelte` - Navigation sidebar
- `src/app.css` - Global styles, CSS variables

## Database (Supabase)

- All tables in the `vitacora` schema with RLS enabled, scoped by `auth.uid()`
- Key tables: `tasks`, `projects`, `books`, `learning`, `memory_album`, `calendar_events`, `calendar_todos`, `expenses`, `skills_md`, `useful_links`, `date_ideas`, `xp_log`, `badges`, `user_badges`
- Migrations live in `supabase/migrations/` (numbered `00N_*.sql`)
- Storage bucket: `memories` (public), folders keyed by user ID
- Partner pairing uses user metadata (`partner_code`, `partner_id`), not tables

## Routing & Features

- `/` - redirect to `/dashboard` or `/auth`
- `/dashboard` - global XP/level, area bars, today's tasks, books, expense chart, week planner
- `/work` - tabs: kanban (`to_do`, `doing`, `done`, `to_review`), projects, links, skills.md editor
- `/goals` - tabs: vision, books, learning, memories, calendar, successes, rewards, expenses
- `/partner` - connect via 6-char code, shared date ideas, movie roulette
- `/profile` - XP per area, badges, activity log, PNG export
- Tab state persists via URL search params

## XP System

- Areas: work, education, selfcare, social, health, finance
- Level formula: `level = floor(sqrt(totalXP / 100)) + 1`
- `XP_VALUES` (`src/lib/utils/xp.ts`): task 10, book 50, book page 2, success 30, learning 15, memory 5, reward 20
- XP gains logged to `xp_log`; badges in `PREDEFINED_BADGES`

## Important Patterns

**Adding a feature:**
1. Create migration in `supabase/migrations/`
2. Add type in `src/lib/types/index.ts`
3. Add repository method in `src/lib/services/repository.ts`
4. Implement component in route page
5. Verify types (`pnpm run check`, only with user authorization)

**State:** Svelte 5 runes (`$state()`, `$derived()`, `$effect()`); user via `page.data.user?.id`; repository pattern for data access.

**Modals:** use `src/lib/components/CardPreviewModal.svelte` for card previews/edits; shared `.modal-backdrop` and `.modal` styles for other dialogs.

## Style Guide

- **Colors** (`src/app.css`): `--bg #0f1117`, `--bg2 #161b25`, `--bg3 #1e2535`, `--surface #242b3d`, `--surface2 #2e3650`, `--border #333d57`, `--text #e8eaf0`, `--text2 #9aa3bd`, `--text3 #636d8a`; accents: `--accent-green #73e7bd`, `--accent-yellow #ebd57f`, `--accent-orange #ee9863`, `--accent-blue #5d99ee`, `--accent-purple #9294f5`, `--accent-red #ee8888`
- **Typography**: Syne (display), DM Sans (body), Space Mono (mono); loaded in `app.html`
- **Spacing**: 32px main padding; radius 10px/16px; sidebar 240px
- **Buttons**: `btn-primary`, `btn-secondary`, `btn-ghost`; custom card and modal-backdrop patterns
- **Responsive**: desktop > 900px, tablet 640-900px, mobile < 640px
- Never hardcode hex in components; use CSS variables
- Accessible: keyboard navigation, ARIA roles
- Code: Svelte 5 runes only; TypeScript strict, no `any`; no comments unless asked; Spanish UI

## Commands

```bash
pnpm run dev      # Start dev server
pnpm run build    # Production build
pnpm run check    # Type checking (svelte-check)
pnpm run watch    # wrangler tail (production logs)
```

## Deployment Policy

- When user says "deploy", use the deploy skill
- Requires `CLOUDFLARE_API_TOKEN`
- Build: `pnpm run build` (1-3 min)
- Merge with master before push; notify conflicts, user solves them
- Deploy by pushing: `git push origin master`
- After code changes: commit and push to master first, then offer to deploy
- BEFORE PUSH, ask user if version needs updating: MAJOR.MINOR.PATCH

## Workflow

- ALWAYS use `pnpm` not `npm`
- Always create a branch for a feature/fix or group of universal changes
- Review consistency of codebase and new code
- ONLY AFTER deploy, delete local branches merged into master

## Constraints

- Secrets only via `$env/dynamic/public` in server-side code
- DO NOT read `.env.*` files
