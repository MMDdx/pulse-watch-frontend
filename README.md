# Pulsewatch Frontend

The web application for Pulsewatch — an API monitoring platform built on the NestJS backend in this repository. **Know when your APIs stop beating.**

## Stack

- **React 19 + TypeScript** (strict) with **Vite 8**
- **Tailwind CSS 4** + hand-rolled **shadcn/ui-style components** (Radix primitives)
- **React Router 7** — routes carry the organization id (`/app/:organizationId/...`)
- **TanStack Query 5** — server state, caching, polling and invalidation
- **Axios** client with JWT bearer injection and 401 handling
- **React Hook Form + Zod** for forms and validation
- **Recharts** for response-time charts, **Lucide** icons, **date-fns** dates
- **Sonner** toasts
- **Vitest + React Testing Library + MSW** for tests

## Getting started

```bash
cd frontend
bun install
cp .env.example .env   # adjust VITE_API_BASE_URL if needed
bun run dev            # http://localhost:5173
```

The frontend calls `VITE_API_BASE_URL` directly, so the backend must allow the frontend origin. The backend (as of the commit "preparing the app for a front end") reads allowed origins from `FRONTEND_ORIGIN` (comma-separated) and always allows `http://localhost:5173` outside production. Set `FRONTEND_ORIGIN` on the backend to your deployed frontend URL in production. **If the deployment predates that commit, the API sends no CORS headers and browsers will block requests — redeploy the latest main.**

## Auto-refresh

Data refreshes on its own — users never need to hit Refresh:

- **Monitor detail**: monitors/checks/stats/timeseries poll slightly slower than the monitor's own interval (`intervalSeconds + 5s`, clamped to 10–60s). Paused monitors stop polling.
- **Monitors list / dashboard**: poll relative to the fastest ACTIVE monitor's interval (same clamp).
- **Manual check**: the queue timestamp is captured *before* the request is submitted; the history is then polled every 3s until a check newer than that timestamp lands (max 60s), so even a very fast worker is counted.

## Response-time chart

The chart uses `GET /organizations/:orgId/monitors/:id/timeseries?period=1h|24h|7d` — one point per time bucket within the selected period (1h → 1m buckets, 24h → 15m, 7d → 2h), so the chart always matches the stats selector. Backends predating the endpoint (404) fall back to the latest checks with an **evenly spaced x-axis (band scale)** — important when the backend idles between bursts (Render free tier sleeps → hours-long gaps, then several checks seconds apart): a time scale would squeeze those fresh checks into a single pixel, while band spacing shows every check as its own visible point.

## Roles

The role is always re-resolved from the backend (`GET /organization/:id` → `currentUserRole`) when entering or switching an organization — no cached localStorage role. A missing field or a failed request resolves to **no role**: administrative controls stay hidden (never an optimistic OWNER). Privileged controls are hidden until the role resolves, and a 403 demotes the view immediately.

## Vercel SPA routing

`vercel.json` rewrites all paths to `index.html`, so deep links like `/app/:orgId/monitors/:monitorId` survive refresh and direct navigation. The backend's CORS allowlist is driven by `FRONTEND_ORIGIN` (comma-separated); set your Vercel URL(s) there on deploy.

## Themes

Light and dark themes with a toggle in the header (and on the public home page). The choice is stored in `localStorage` (`pulsewatch.theme`); the first visit follows the OS `prefers-color-scheme` preference, defaulting to dark. Both palettes are CSS variables in `src/styles/globals.css`, and the response-time chart re-reads them at render time.

## Public home page

`/` is a public landing page explaining the project — uptime monitoring, scheduled & manual checks, stats, automatic incidents — with an About section crediting **Mohammad Kabiri**. Sign-in users get a direct "Open dashboard" link.

## Scripts

| Command | Purpose |
| --- | --- |
| `bun run dev` | Vite dev server |
| `bun run build` | Type-check (`tsc -b`) + production build to `dist/` |
| `bun run preview` | Serve the production build locally |
| `bun run test` | Vitest suite (MSW-mocked API) |
| `bun run test:watch` | Vitest in watch mode |
| `bun run typecheck` | `tsc -b` only |

## Environment variables

| Variable | Meaning |
| --- | --- |
| `VITE_API_BASE_URL` | **Required.** Base URL of the NestJS API, no trailing slash. Remote: `https://pulsewatch-wviv.onrender.com`; local backend: `http://localhost:3000`. There is no hard-coded fallback — a build without it shows a configuration screen instead of calling a wrong host. |
| `VITE_API_TIMEOUT_MS` | Optional request timeout (default 30000). Generous because Render's free tier takes ~50s to wake a sleeping API; without it, create actions could spin forever. |

## Project layout

Feature-based structure under `src/`:

- `app/` — `App.tsx`, `router.tsx`, `providers.tsx`
- `components/` — `ui/` (design system primitives), `layout/` (shell, sidebar, header, mobile nav, org switcher), `shared/` (badges, stat cards, states, pagination, confirm dialog)
- `features/` — `auth`, `organizations`, `dashboard`, `monitors`, `incidents`, `members` (each with `api/`, `pages/`, `components/`, `schemas/`, `types/` as applicable)
- `context/` — `AuthContext` (token lifecycle) and `OrganizationContext` (org scoping + role hints)
- `hooks/` — shared mutation-error helper
- `lib/` — `api-client.ts` (Axios + interceptors), `query-client.ts` (query keys), `utils.ts`
- `types/` — API response types mirrored from the Prisma schema
- `test/` — Vitest setup, MSW handlers, test utilities

## How it talks to the backend

All endpoints are called exactly as the NestJS controllers define them (no global prefix): `POST /auth/login|register`, `GET|POST /organization`, `GET /organization/:id`, members add/remove, `GET /organizations/:orgId/dashboard`, monitors CRUD + `pause`/`resume`/`check` (202) + `checks` (page/limit) + `stats` (1h|24h|7d), `GET /incident/:orgId[/:incidentId]`.

Authentication: login returns `{ accessToken }` (JWT); the token is stored in `localStorage` and attached as a bearer header. Any 401 clears the session and redirects to `/login`. No refresh-token endpoint exists in the backend, so expiry requires re-login.

Monitoring behavior surfaced by the UI (owned by the backend): checks run through BullMQ + Redis; incidents open automatically after 3 consecutive failures and auto-resolve on recovery; monitors pause after 6 consecutive failures with email notification; manual checks are queued (HTTP 202) and never fabricated client-side.

## Role-based UI

The backend has no "my membership" endpoint, so the UI keeps a per-organization role hint (optimistically OWNER, demoted to MEMBER on the first 403). The backend is always the authority — hidden buttons are a UX nicety, not a security boundary. The members page shows a locally-tracked roster because no member-list endpoint exists.

## Known backend gaps (would require backend work)

1. **Redeploy** the backend: the live deployment still predates the CORS commit and the members/role endpoints below.
2. ~~`GET /organization/:id/members`~~ — added by you; the frontend now renders the real member list with emails, falling back to a local roster on old deployments (404).
3. ~~"my role" in org detail~~ — added as `currentUserRole`; the frontend uses it on first visit per organization. A 403 still demotes the stored hint.
4. Members are added by **user UUID**, not email — an email lookup endpoint would improve the add-member form.
