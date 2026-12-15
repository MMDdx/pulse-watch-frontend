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
bun install
cp .env.example .env   # adjust VITE_API_BASE_URL if needed
bun run dev            # http://localhost:5173
```

The frontend calls `VITE_API_BASE_URL` directly, so the backend must allow the frontend origin. The backend reads allowed origins from `FRONTEND_ORIGIN` (comma-separated) and always allows `http://localhost:5173` outside production. Set `FRONTEND_ORIGIN` on the backend to your deployed frontend URL in production. The backend also reads `FRONTEND_URL` to build invitation links (`FRONTEND_URL/accept-invitation?token=…`).

## Themes

Light and dark themes with a toggle in the header (and on the public home page). The choice is stored in `localStorage` (`pulsewatch.theme`); the first visit follows the OS `prefers-color-scheme` preference, defaulting to dark. Both palettes are CSS variables in `src/styles/globals.css`, and the response-time chart re-reads them at render time.

## Public home page

`/` is a public landing page explaining the project — uptime monitoring, scheduled & manual checks, stats, automatic incidents — with an About section crediting **Mohammad Kabiri**. Sign-in users get a direct "Open dashboard" link.

## Routes

| Route | Description |
| --- | --- |
| `/` | Public landing page |
| `/login`, `/register` | Authentication (redirects away when already signed in) |
| `/accept-invitation` | Public invitation acceptance — captures the token from `?token=…` into `sessionStorage`, then guides the visitor through login/registration before accepting |
| `/app` | Organization selection (requires sign-in). Exactly one organization auto-redirects to its dashboard; creation remains available via the header switcher everywhere |
| `/app/:organizationId/dashboard` | Organization dashboard |
| `/app/:organizationId/monitors[...]` | Monitor list, create, detail (timeseries chart, manual check, lifecycle) |
| `/app/:organizationId/incidents[/:incidentId]` | Incident list and detail (acknowledgment, manual creation) |
| `/app/:organizationId/members` | Member roster + email invitation management. Removal follows the backend guard: OWNER may remove anyone, ADMIN only regular MEMBERs (never other ADMINs or the OWNER); the remove button stays hidden while the role is resolving |

## Account menu

The top-right user menu shows the **authenticated user's email** (from the `{ sub, email }` claims the backend signs into the access token — no extra request, never the selected organization's inviter or another member's address). The email truncates visually on narrow screens; the full address stays available through the label's `title` tooltip. If no token is stored or its claims lack an email, the label falls back to "Account". Sign out remains the only menu action.

## Organization switcher and creation

The header's organization switcher lists **Your organizations** (the selected one highlighted with a check) and, below a separator, a **+ Create organization** action. Clicking an organization switches to its dashboard. The create action opens a shared dialog (3–20-character Zod validation, same rules as the selection page's inline form, same `createOrganization()` API function); on success the organizations list is updated and invalidated, the new organization is selected, and the app navigates to `/app/:organizationId/dashboard`.

A user with exactly one organization still auto-redirects from `/app` into that organization's dashboard — creation stays reachable at all times through the switcher's create action (and the selection page keeps its inline form for zero/multiple-organization users). Both entry points share one dialog/schema/API path; there is no second implementation.

## Mobile layout

The app is verified against seven viewport sizes (320, 360, 375, 390, 430, 768, 1280 px) across twelve routes (landing, auth, organization selection, dashboard, monitor list/create/detail, incident list/detail, members, invitation acceptance) with a headless-Chromium sweep measuring `document.scrollWidth` — no horizontal overflow anywhere. The mobile-specific pieces: the bottom navigation reserves `env(safe-area-inset-bottom)` (home-indicator safe) with ≥44px touch targets; the header's title/switcher/theme/user cluster fits 320px (the switcher narrows and truncates org names below `sm`); dialogs cap at `calc(100dvh - 2rem)` with internal vertical scrolling so long forms stay usable with the keyboard open; and the monitor check history renders as compact cards below `sm` instead of the five-column table.

## Incident acknowledgment

Any organization member can acknowledge an **OPEN** incident from its detail page (`POST /incident/:orgId/:incidentId/acknowledge`). The button disappears once the incident is `ACKNOWLEDGED` or `RESOLVED`; repeat acknowledgments are idempotent on the backend (the original acknowledging user and timestamp are kept), and `RESOLVED` incidents answer `409`. The detail page and list show who acknowledged an incident and when; the information is preserved after the worker auto-resolves the incident on recovery. A `409` from the acknowledge endpoint refreshes the incident so the latest server state is shown.

## Manual incident creation

Incidents normally open automatically after repeated monitor failures, but the backend also exposes `POST /incident/:orgId` (`CreateIncidentDto`: `title` + `monitorId`). Organization admins (the server-resolved role, not the local hint) see a **Create incident** action on the incidents page: a dialog with a title field and a monitor selector limited to the organization's own monitors (the backend rejects a monitor from another organization with 404). A successful creation opens the incident as `OPEN` with the current time as start, invalidates the incidents list and dashboard queries, and surfaces errors as toasts. Backend permissions remain the authority — the UI gate is for correctness, and the service layer rejects non-admin submissions (403).

## Email invitations

Members are added **by email invitation**, not user UUID:

1. An OWNER (or an ADMIN, for the MEMBER role) enters an email and role on the members page (`POST /organization/:id/invitations`, default role MEMBER; OWNER is never offered — the backend rejects it with 400).
2. The backend generates a secure token, stores only its SHA-256 hash, and emails the raw token as a link (`FRONTEND_URL/accept-invitation?token=…`) via Maileroo. The raw token is never present in any API response, and the frontend never renders or logs it.
3. The invitations list (`GET /organization/:id/invitations`) shows PENDING / ACCEPTED / REVOKED / **EXPIRED** badges — EXPIRED is computed by the backend for a pending invitation past its 7-day expiry, never altered client-side.
4. PENDING invitations can be **revoked** (`DELETE /organization/:id/invitations/:invitationId`, with a confirmation dialog; revoking an accepted/expired invitation answers 409).
5. EXPIRED/REVOKED invitations can be **reinvited** — the same create endpoint re-issues the record with a fresh token and expiry. An active invitation for the same email answers 409 ("An active invitation already exists for this email.").

Authorization (server-enforced; the UI hides what the role does not allow): OWNER invites MEMBER/ADMIN and revokes or reinvites any invitation; ADMIN invites, revokes and reinvites MEMBERs only — the reinvite button follows the same rule as a fresh invite (reissuing an ADMIN invitation as ADMIN would 403); MEMBERs see neither form nor list.

## Invitation acceptance

`/accept-invitation` is public, but **acceptance requires a signed-in user** (backend contract: `POST /invitations/accept` is JWT-guarded):

- The page reads `?token=…` once, stores it in `sessionStorage` (key `pulsewatch.pendingInvitationToken` — never `localStorage`), and immediately strips it from the URL with a replace navigation. The token is never logged or rendered. If sessionStorage is unavailable (blocked storage, some private modes), the token falls back to an in-memory copy for the rest of the visit.
- Unauthenticated visitors see a "You're invited to join Pulsewatch." screen with Sign-in / Create-account links; the token survives the login/registration round trip in the same browser tab.
- Authenticated users see "You're about to join an organization." and an **Accept Invitation** button.
- On success the stored token is cleared, organization queries are invalidated, and the user is navigated to `/app/:organizationId/dashboard` using the organization the backend returned.
- The backend enforces that the signed-in email matches the invited email; on `403` the page explains the mismatch and offers account switching — **"Use a different account" logs out first** (a signed-in visitor would otherwise be redirected away from `/login` by the auth guard), and the pending token survives the logout in sessionStorage so login can route them back to finish acceptance. `409` messages differentiate already-accepted / revoked / expired / already-a-member. `404` shows an unavailable invitation; `429` shows retry guidance; `5xx` shows a retryable error and preserves the token.

## Role resolution

`GET /organization/:id` returns `currentUserRole`. The role is re-fetched from the server every time an organization is entered or switched; the localStorage hint (`pulsewatch.roles`) is only a cache to avoid flashing hidden controls and is never the authority. Privileged controls stay hidden until the role resolves — `isAdmin` is false while `roleResolved` is false, so a stale cached ADMIN hint can never reveal management buttons ahead of the server's answer — and any `403` demotes the UI immediately. The backend is always the authority — hidden buttons are a UX nicety, not a security boundary.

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

Deployment: `vercel.json` contains the SPA rewrite (direct navigation and refresh on nested React Router routes work on Vercel) plus these headers on every response — the source pattern `/(.*)` covers `/`, `/login`, `/app`, `/accept-invitation` and every other route (enforced, not report-only):

- `Referrer-Policy: no-referrer` — invitation links carry a token in the query string; the acceptance page strips it from the visible URL immediately after capture, and this header keeps the token out of the `Referer` header on any outbound navigation in between. Nothing in the app reads `Referer`, so stripping it has no functional impact.
- `X-Content-Type-Options: nosniff` and `X-Frame-Options: DENY` — no MIME sniffing, no embedding.
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), interest-cohort=()` — the app uses none of these capabilities.
- `Strict-Transport-Security: max-age=31536000` — the deployment is HTTPS-only on Vercel. `includeSubDomains` is deliberately omitted: this header would then force HTTPS on every subdomain of the deployed hostname, and this project does not control subdomains that may be added to a custom domain later.
- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src 'self' https://pulsewatch-wviv.onrender.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`.

CSP details, verified against the production bundle in a headless browser (the app rendered with zero violations under this exact policy; the one `frame-ancestors` console warning seen there was an artifact of meta-tag delivery and does not apply to the header Vercel sends):

- `script-src 'self'` — all scripts are the app's own bundled assets; no inline scripts, no `unsafe-eval`, no third-party script origins.
- `style-src 'self' 'unsafe-inline'` — the `unsafe-inline` keyword is required, not convenience: sonner injects its toast stylesheet and recharts injects animation keyframes as runtime `<style>` elements, and the UI libraries write inline `style` attributes for positioning (Radix popper, recharts sizing). Serving the page with `style-src 'self'` alone produced blocked-inline-style violations with content-dependent hashes (they change per load, so hash/nonce alternatives are not viable without refactoring those libraries). `script-src` has no such exception.
- `img-src 'self'` — the bundle contains no `data:` image URIs; icons are inline SVG and the favicon is a same-origin file.
- `connect-src 'self' https://pulsewatch-wviv.onrender.com` — exactly the app's own origin and the production NestJS API; no wildcards. If the API origin changes, this list must change with it.

## Security posture and known limitations

The frontend renders everything through React's default escaping — the code base contains no `dangerouslySetInnerHTML`, no `innerHTML` writes, no `eval`, no HTML-string rendering, and no token/credential logging. Invitation tokens are never placed in `localStorage` (sessionStorage with an in-memory fallback only) and are stripped from the URL immediately after capture; the acceptance page loads no analytics or third-party resources.

The known architectural limitation, accepted for this project: the JWT is stored in `localStorage` and sent via the `Authorization` header. Any successful XSS on the page could read it. Moving to Secure HttpOnly cookies would require coordinated backend changes (cookie issuance, credentialed CORS, CSRF protection) and was deliberately out of scope; the CSP above (no `unsafe-eval`, `script-src 'self'`) reduces the XSS attack surface but is not a guarantee — `style-src 'unsafe-inline'` in particular remains a potential injection channel, so this document does not claim the frontend is fully XSS-proof.

## Project layout

Feature-based structure under `src/`:

- `app/` — `App.tsx`, `router.tsx`, `providers.tsx`
- `components/` — `ui/` (design system primitives), `layout/` (shell, sidebar, header, mobile nav, org switcher with create action), `shared/` (badges, stat cards, states, pagination, confirm dialog)
- `features/` — `auth`, `organizations` (incl. `invitations-api`, `InvitationsSection`, `AcceptInvitationPage`, `CreateOrganizationDialog`), `dashboard`, `monitors`, `incidents` (acknowledgment, manual creation), `members`
- `context/` — `AuthContext` (token lifecycle) and `OrganizationContext` (org scoping + server-resolved role)
- `hooks/` — shared mutation-error helper
- `lib/` — `api-client.ts` (Axios + interceptors), `query-client.ts` (query keys), `current-user.ts` (JWT claims: session user id + email), `utils.ts`
- `types/` — API response types mirrored from the Prisma schema
- `test/` — Vitest setup, MSW handlers, test utilities

## How it talks to the backend

All endpoints are called exactly as the NestJS controllers define them (no global prefix): `POST /auth/login|register`, `GET|POST /organization`, `GET /organization/:id` (incl. `currentUserRole`), `GET /organization/:id/members`, `POST /organization/:id/invitations`, `GET /organization/:id/invitations`, `DELETE /organization/:id/invitations/:invitationId`, `POST /invitations/accept`, `GET /organizations/:orgId/dashboard`, monitors CRUD + `pause`/`resume`/`check` (202) + `checks` (page/limit) + `stats` (1h|24h|7d) + `timeseries` (1h|24h|7d, server-bucketed response-time averages), `GET /incident/:orgId[/:incidentId]`, `POST /incident/:orgId/:incidentId/acknowledge`.

Authentication: login returns `{ accessToken }` (JWT); the token is stored in `localStorage` and attached as a bearer header. Any 401 clears the session and redirects to `/login`. No refresh-token endpoint exists in the backend, so expiry requires re-login. Registration does **not** return a token — the register page signs in right after registering.

Session-cache isolation: logout — manual, automatic (any 401), or a logout in another browser tab (via the `storage` event) — clears the entire TanStack Query cache and resets the organization/role/role-resolution state, so a different user signing in on the same browser never sees the previous user's organizations, monitors, members or incidents from cache; a new session always re-fetches from the API. The one deliberate exception is the pending invitation token, which lives in `sessionStorage` (not the query cache) and survives logout so the wrong-account-then-right-account invitation flow keeps working.

Monitoring behavior surfaced by the UI (owned by the backend): checks run through BullMQ + Redis; incidents open automatically after 3 consecutive failures and auto-resolve on recovery; monitors pause after 6 consecutive failures with email notification; manual checks are queued (HTTP 202), the check history is polled every 3 s until a check newer than the submission timestamp appears (60 s cap) and no result is ever fabricated client-side.

## Automatic refresh (HTTP polling — no WebSockets)

| Page | Interval | Stops when |
| --- | --- | --- |
| Monitor detail (monitor, checks, stats, timeseries) | `(intervalSeconds + 5) s`, clamped to 10–60 s | monitor is PAUSED (re-evaluated after every refetch) |
| Monitors list | fastest ACTIVE monitor's `(intervalSeconds + 5) s`, clamped to 10–60 s | no monitor is ACTIVE |
| Incidents list | 30 s | never (new incidents can open at any time, even when all shown are RESOLVED) |
| Incident detail | 30 s while OPEN/ACKNOWLEDGED | incident is RESOLVED |
| Dashboard | 30 s | — |

All polling uses `refetchIntervalInBackground: false`, so inactive browser tabs generate no requests. Filters and search are component state and survive refetches. This is plain HTTP polling — there are no WebSocket or SSE updates.

## Monitor detail auto-refresh

While a monitor detail page is open and the monitor is **ACTIVE**, all four of its queries — monitor, check history, statistics and time series — refetch automatically so scheduled checks appear without manual refresh. The interval is `(intervalSeconds + 5) × 1000` ms, clamped between 10 and 60 seconds (e.g. a 60 s monitor polls every 65 s → clamped to 60 s; a 30 s monitor polls every 35 s). When the monitor becomes **PAUSED** (manually or by auto-pause), polling stops — no scheduled checks are being saved, so periodic requests would be waste; the monitor query re-evaluates its own status after every refetch and halts the schedule. `refetchIntervalInBackground: false` keeps inactive browser tabs from generating requests, and changing the chart period (1h / 24h / 7d) swaps to the matching time-series query key without touching the schedule. Manual checks additionally poll the check history every 3 s until the persisted check appears (a 202 response only means the job was queued — the UI never fabricates a result), then invalidate and refresh all monitor data; the polling timer is cleared on unmount and guarded against overlapping requests.

## Missing time-series buckets

The backend's PostgreSQL `DATE_BIN` aggregation only returns a point when a bucket contains at least one check — a bucket with zero checks simply does not exist in the response. The frontend therefore generates the full bucket timeline the selected period implies (1h → 60 s buckets, 24h → 900 s, 7d → 7200 s; boundaries aligned to the backend's `DATE_BIN` grid, never reaching before the monitor's creation) and merges the real server points into it. An empty bucket is rendered as `{ checks: 0, responseTime: null }` — no fabricated response times, never a fake "0 ms". The chart then visibly distinguishes three states: successful observations (line with points), buckets where every check failed (gap in the line, tooltip reports "All checks in this bucket failed"), and intervals with no recorded checks (gap in the line, tooltip reports "No checks recorded in this bucket"). `connectNulls` stays off, so both gap kinds break the response-time line instead of being bridged over. The check-volume bar chart below renders the same bucket data (successful/failed counts, its own scale); the raw-check fallback for older deployments is unchanged.
