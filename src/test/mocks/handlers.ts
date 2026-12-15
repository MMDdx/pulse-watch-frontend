import { http, HttpResponse } from "msw";

export const API_BASE = "https://pulsewatch-wviv.onrender.com";

export const mockUserId = "11111111-ece4-412b-81f6-2724c9805569";

export const mockToken =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS1lY2U0LTQxMmItODFmNi0yNzI0Yzk4MDU1NjkiLCJlbWFpbCI6Im93bmVyQHRlc3QuZGV2IiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE5MDAwMDAwMDB9.sig";

/**
 * Returns a 401 response unless the request carries a well-formed bearer
 * token — a JWT whose payload decodes to a `sub` claim (the real backend's
 * JwtAuthGuard validates the signature; this mock stands in for that check).
 * Accepting any test-minted token with a sub claim (rather than one exact
 * string) lets tests authenticate as different accounts (e.g. the Header
 * email tests) while requests without any token still 401.
 */
function requireAuth(request: Request) {
  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice("Bearer ".length) : null;
  let sub: string | null = null;
  if (token) {
    try {
      const payload = JSON.parse(
        atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
      ) as { sub?: string };
      sub = payload.sub ?? null;
    } catch {
      sub = null;
    }
  }
  return sub
    ? null
    : HttpResponse.json(
        { message: "Unauthorized", error: "Unauthorized", statusCode: 401 },
        { status: 401 },
      );
}

export const organizationId = "org-1";
export const monitorId = "mon-1";
export const incidentId = "inc-1";

// ---------------------------------------------------------------------------
// Shared incident mock state — lets tests acknowledge an incident and then
// re-read the reflected state through the list/detail handlers.
// ---------------------------------------------------------------------------
let incidentState = {
  status: "OPEN" as "OPEN" | "ACKNOWLEDGED" | "RESOLVED",
  title: "Primary API outage" as string,
  startedAt: new Date().toISOString(),
  resolvedAt: null as string | null,
  acknowledgedAt: null as string | null,
  acknowledgedById: null as string | null,
  acknowledgedBy: null as { id: string; email: string } | null,
};

export function resetIncidentState() {
  incidentState = {
    status: "OPEN",
    title: "Primary API outage",
    startedAt: new Date().toISOString(),
    resolvedAt: null,
    acknowledgedAt: null,
    acknowledgedById: null,
    acknowledgedBy: null,
  };
}

export function setIncidentStatus(status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED") {
  incidentState.status = status;
  if (status === "ACKNOWLEDGED" || status === "RESOLVED") {
    incidentState.acknowledgedAt ??= new Date().toISOString();
    incidentState.acknowledgedById ??= mockUserId;
    incidentState.acknowledgedBy ??= { id: mockUserId, email: "owner@test.dev" };
  }
  if (status === "RESOLVED") {
    incidentState.resolvedAt = new Date().toISOString();
  }
}

function incidentFixture() {
  return {
    id: incidentId,
    monitorId,
    title: incidentState.title,
    status: incidentState.status,
    startedAt: incidentState.startedAt,
    resolvedAt: incidentState.resolvedAt,
    acknowledgedAt: incidentState.acknowledgedAt,
    acknowledgedById: incidentState.acknowledgedById,
    acknowledgedBy: incidentState.acknowledgedBy,
    createdAt: incidentState.startedAt,
    updatedAt: new Date().toISOString(),
    monitor: { id: monitorId, name: "Primary API", url: "https://api.acme.dev/health" },
  };
}

// ---------------------------------------------------------------------------
// Shared invitation mock store. Mirrors the backend's OrganizationInvitation
// model: stored statuses are PENDING/ACCEPTED/REVOKED; EXPIRED is computed
// for PENDING entries past expiresAt. The raw token is only set when a test
// seeds one (seedInvitationToken) and is never returned in any response.
// ---------------------------------------------------------------------------
interface MockInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: "MEMBER" | "ADMIN";
  status: "PENDING" | "ACCEPTED" | "REVOKED";
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  invitedBy: { id: string; email: string } | null;
  /** Test-only stand-in for the server's tokenHash. Never exposed. */
  rawToken?: string;
}

const invitationStore: MockInvitation[] = [];

export function resetInvitationStore() {
  invitationStore.length = 0;
}

export interface SeedInvitationOptions {
  organizationId?: string;
  email?: string;
  role?: "MEMBER" | "ADMIN";
  status?: "PENDING" | "ACCEPTED" | "REVOKED";
  expiresAt?: Date;
  rawToken?: string;
}

/** Seeds an invitation directly (like the backend e2e suite does) and returns it. */
export function seedInvitation(options: SeedInvitationOptions = {}): MockInvitation {
  const now = new Date();
  const invitation: MockInvitation = {
    id: `inv-seed-${invitationStore.length + 1}-${Math.random().toString(36).slice(2, 8)}`,
    organizationId: options.organizationId ?? organizationId,
    email: options.email ?? "owner@test.dev",
    role: options.role ?? "MEMBER",
    status: options.status ?? "PENDING",
    expiresAt: (options.expiresAt ?? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)).toISOString(),
    acceptedAt: options.status === "ACCEPTED" ? now.toISOString() : null,
    revokedAt: options.status === "REVOKED" ? now.toISOString() : null,
    createdAt: now.toISOString(),
    invitedBy: { id: mockUserId, email: "owner@test.dev" },
    rawToken: options.rawToken,
  };
  invitationStore.push(invitation);
  return invitation;
}

const monitorFixture = (id: string, status: string) => ({
  id,
  organizationId,
  name: "Primary API",
  url: "https://api.acme.dev/health",
  type: "HTTP",
  intervalSeconds: 60,
  timeoutSeconds: 10,
  status,
  consecutiveFailures: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

export const handlers = [
  // ----- auth -----
  http.post(`${API_BASE}/auth/login`, async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string };
    if (body?.email === "owner@test.dev" && body?.password === "Password123!") {
      return HttpResponse.json({ accessToken: mockToken });
    }
    return HttpResponse.json(
      { message: "Invalid email or password", error: "Unauthorized", statusCode: 401 },
      { status: 401 },
    );
  }),

  http.post(`${API_BASE}/auth/register`, async ({ request }) => {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      confirmPassword?: string;
    };
    if (!body?.email || !body?.password || !body?.confirmPassword) {
      return HttpResponse.json(
        { message: "please provide all fields! (email, password, confirmPassword)", statusCode: 400 },
        { status: 400 },
      );
    }
    if (body.password !== body.confirmPassword) {
      return HttpResponse.json(
        { message: "Password and confirm password do not match!", statusCode: 400 },
        { status: 400 },
      );
    }
    if (body.email === "taken@test.dev") {
      return HttpResponse.json({ message: "Email already exists", statusCode: 409 }, { status: 409 });
    }
    return HttpResponse.json(
      {
        id: "user-2",
        email: body.email,
        role: "USER",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { status: 201 },
    );
  }),

  // ----- organizations -----
  http.get(`${API_BASE}/organization`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json([
      {
        id: organizationId,
        name: "Acme Corp",
        slug: "acme-corp",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ]);
  }),

  http.post(`${API_BASE}/organization`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(
      {
        id: "org-2",
        name: "New Org",
        slug: "new-org",
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
      { status: 201 },
    );
  }),

  http.get(`${API_BASE}/organization/:id`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      id: params.id as string,
      name: "Acme Corp",
      slug: "acme-corp",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      // member-org: current user is a MEMBER; admin-org: an ADMIN; else OWNER.
      currentUserRole: params.id === "member-org" ? "MEMBER" : params.id === "admin-org" ? "ADMIN" : "OWNER",
    });
  }),

  // Member list (newer backend versions only; tests can 404 this to exercise fallback)
  http.get(`${API_BASE}/organization/:id/members`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      members: [
        {
          userId: mockUserId,
          email: "owner@test.dev",
          role: "OWNER",
          joinedAt: "2026-01-01T00:00:00Z",
        },
        {
          userId: "user-2",
          email: "teammate@test.dev",
          role: "MEMBER",
          joinedAt: "2026-01-02T00:00:00Z",
        },
      ],
    });
  }),

  // ----- dashboard -----
  http.get(`${API_BASE}/organizations/:organizationId/dashboard`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      summary: { totalMonitors: 2, activeMonitors: 1, pausedMonitors: 1, openIncidents: 1 },
      recentMonitors: [
        {
          id: monitorId,
          name: "Primary API",
          url: "https://api.acme.dev/health",
          status: "ACTIVE",
          intervalSeconds: 60,
          timeoutSeconds: 10,
          consecutiveFailures: 0,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-02T00:00:00Z",
          lastCheck: {
            id: "check-1",
            monitorId,
            status: "SUCCESS",
            statusCode: 200,
            responseTime: 142,
            errorMessage: null,
            checkedAt: new Date().toISOString(),
          },
        },
      ],
      recentIncidents: [
        {
          id: incidentId,
          monitorId,
          title: "Primary API outage",
          status: "OPEN",
          startedAt: new Date().toISOString(),
          resolvedAt: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          monitor: { id: monitorId, name: "Primary API", url: "https://api.acme.dev/health" },
        },
      ],
    });
  }),

  // ----- monitors -----
  http.get(`${API_BASE}/organizations/:organizationId/monitors`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    // empty-org: an organization with no monitors (manual incident creation
    // has nothing to attach to).
    if (params.organizationId === "empty-org") return HttpResponse.json([]);
    return HttpResponse.json([monitorFixture(monitorId, "ACTIVE")]);
  }),

  http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.monitorId !== monitorId) {
      return HttpResponse.json(
        { message: `Monitor with id ${params.monitorId} not found!`, statusCode: 404 },
        { status: 404 },
      );
    }
    return HttpResponse.json(monitorFixture(params.monitorId as string, "ACTIVE"));
  }),

  http.post(`${API_BASE}/organizations/:organizationId/monitors`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(monitorFixture("mon-new", "PAUSED"), { status: 201 });
  }),

  http.patch(`${API_BASE}/organizations/:organizationId/monitors/:monitorId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      ...monitorFixture(params.monitorId as string, "ACTIVE"),
      updatedAt: new Date().toISOString(),
    });
  }),

  http.delete(`${API_BASE}/organizations/:organizationId/monitors/:monitorId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(monitorFixture(params.monitorId as string, "PAUSED"));
  }),

  http.post(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/pause`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(
      {
        ...monitorFixture(params.monitorId as string, "PAUSED"),
        updatedAt: new Date().toISOString(),
      },
      { status: 201 },
    );
  }),

  http.post(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/resume`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(
      {
        ...monitorFixture(params.monitorId as string, "ACTIVE"),
        updatedAt: new Date().toISOString(),
      },
      { status: 201 },
    );
  }),

  http.post(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/check`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(
      { message: "Manual check queued successfully.", monitorId: params.monitorId as string, jobId: "42" },
      { status: 202 },
    );
  }),

  http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/checks`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    const data = [
      {
        id: "check-1",
        monitorId: params.monitorId as string,
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 120,
        errorMessage: null,
        checkedAt: new Date().toISOString(),
      },
    ];
    return HttpResponse.json({ data, total: 1, limit: 20, totalPages: 1 });
  }),

  http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/stats`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      period: "24h",
      totalChecks: 100,
      successfulChecks: 95,
      failedChecks: 5,
      uptimePercentage: 95,
      averageResponseTime: 130.5,
    });
  }),

  // Response-time time series (server-side bucketed averages).
  http.get(
    `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
    ({ request, request: req }) => {
      const denied = requireAuth(request);
      if (denied) return denied;
      const period = new URL(req.url).searchParams.get("period") ?? "24h";
      const bucketSeconds = period === "1h" ? 60 : period === "24h" ? 900 : 7200;
      const bucketCount = period === "1h" ? 8 : period === "24h" ? 12 : 16;
      const points = Array.from({ length: bucketCount }, (_, i) => ({
        bucket: new Date(Date.now() - (bucketCount - i) * bucketSeconds * 1000).toISOString(),
        averageResponseTime: 110 + ((i * 37) % 90),
        failed: i % 6 === 0 ? 1 : 0,
        checks: 6,
      }));
      return HttpResponse.json({ period, bucketSeconds, points });
    },
  ),

  // ----- incidents -----
  // Manual incident creation — mirrors the backend: POST /incident/:orgId
  // with CreateIncidentDto { title, monitorId }, admin-only, monitor must
  // belong to the organization. "member-org" stands in for a non-admin
  // membership so permission failures can be exercised end-to-end.
  http.post(`${API_BASE}/incident/:organizationId`, async ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.organizationId === "member-org") {
      return HttpResponse.json(
        { message: "Organization administrator role required.", statusCode: 403 },
        { status: 403 },
      );
    }
    const body = (await request.json()) as { title?: string; monitorId?: string };
    if (!body?.title || !body?.monitorId) {
      return HttpResponse.json(
        { message: "title and monitorId must be provided", statusCode: 400 },
        { status: 400 },
      );
    }
    if (body.monitorId !== monitorId) {
      return HttpResponse.json({ message: "Monitor not found.", statusCode: 404 }, { status: 404 });
    }
    incidentState = {
      ...incidentState,
      // A manual creation starts a fresh OPEN incident with the requested title.
      status: "OPEN",
      title: body.title,
      startedAt: new Date().toISOString(),
      resolvedAt: null,
      acknowledgedAt: null,
      acknowledgedById: null,
      acknowledgedBy: null,
    };
    return HttpResponse.json(incidentFixture(), { status: 201 });
  }),

  http.get(`${API_BASE}/incident/:organizationId`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json([incidentFixture()]);
  }),

  http.get(`${API_BASE}/incident/:organizationId/:incidentId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.incidentId !== incidentId) {
      return HttpResponse.json({ message: "Incident not found.", statusCode: 404 }, { status: 404 });
    }
    // Detail includes the monitor and acknowledgedBy (backend Prisma include).
    return HttpResponse.json(incidentFixture());
  }),

  // Incident acknowledgment: idempotent for ACKNOWLEDGED (keeps the original
  // acknowledger/timestamp), 409 for RESOLVED — matches backend rules.
  http.post(`${API_BASE}/incident/:organizationId/:incidentId/acknowledge`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.incidentId !== incidentId) {
      return HttpResponse.json({ message: "Incident not found.", statusCode: 404 }, { status: 404 });
    }
    if (incidentState.status === "RESOLVED") {
      return HttpResponse.json(
        { message: "Only open incidents can be acknowledged.", statusCode: 409 },
        { status: 409 },
      );
    }
    if (incidentState.status === "ACKNOWLEDGED") {
      return HttpResponse.json(incidentFixture());
    }
    incidentState = {
      ...incidentState,
      status: "ACKNOWLEDGED",
      acknowledgedAt: new Date().toISOString(),
      acknowledgedById: mockUserId,
      acknowledgedBy: { id: mockUserId, email: "owner@test.dev" },
    };
    return HttpResponse.json(incidentFixture());
  }),

  // ----- members -----
  http.post(`${API_BASE}/organization/:id/members`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json(
      {
        id: "membership-1",
        organizationId,
        userId: "user-2",
        role: "MEMBER",
        createdAt: new Date().toISOString(),
      },
      { status: 201 },
    );
  }),

  http.delete(`${API_BASE}/organization/:id/members/:memberId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json({
      id: "membership-1",
      organizationId,
      userId: params.memberId as string,
      role: "MEMBER",
      createdAt: new Date().toISOString(),
    });
  }),

  // ----- invitations -----
  // In-memory invitation store mirroring the backend's rules: one invitation
  // per organization+email, PENDING/ACCEPTED/REVOKED stored statuses, EXPIRED
  // computed for PENDING past expiresAt. The raw token is never part of any
  // response — only its hash lives "server-side".
  http.post(`${API_BASE}/organization/:id/invitations`, async ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    const body = (await request.json()) as { email?: string; role?: string };
    const email = (body.email ?? "").trim().toLowerCase();
    const role = body.role ?? "MEMBER";
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return HttpResponse.json(
        { message: "email must be an email", error: "Bad Request", statusCode: 400 },
        { status: 400 },
      );
    }
    if (role === "OWNER") {
      return HttpResponse.json(
        {
          message: "OWNER role cannot be assigned through an invitation.",
          statusCode: 400,
        },
        { status: 400 },
      );
    }
    if (role !== "MEMBER" && role !== "ADMIN") {
      return HttpResponse.json(
        { message: "role must be one of the following values: OWNER, ADMIN, MEMBER", statusCode: 400 },
        { status: 400 },
      );
    }
    if (params.id === "member-org") {
      // MEMBERs cannot invite at all (server would 403 on membership check).
      return HttpResponse.json(
        { message: "Only organization admins can perform this action.", statusCode: 403 },
        { status: 403 },
      );
    }
    if (params.id === "admin-org" && role !== "MEMBER") {
      // ADMINs can only invite MEMBERs.
      return HttpResponse.json(
        { message: "Admins can only invite users with the MEMBER role.", statusCode: 403 },
        { status: 403 },
      );
    }
    const existing = invitationStore.find((i) => i.organizationId === params.id && i.email === email);
    if (existing && existing.status === "PENDING" && new Date(existing.expiresAt) > new Date()) {
      return HttpResponse.json(
        { message: "An active invitation already exists for this email.", statusCode: 409 },
        { status: 409 },
      );
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    if (existing) {
      existing.role = role === "ADMIN" ? "ADMIN" : "MEMBER";
      existing.status = "PENDING";
      existing.expiresAt = expiresAt;
      existing.acceptedAt = null;
      existing.revokedAt = null;
      existing.createdAt = now.toISOString();
      existing.invitedBy = { id: mockUserId, email: "owner@test.dev" };
      return HttpResponse.json({
        id: existing.id,
        email: existing.email,
        role: existing.role,
        status: existing.status,
        expiresAt: existing.expiresAt,
        createdAt: existing.createdAt,
      });
    }
    const invitationRole: "MEMBER" | "ADMIN" = role === "ADMIN" ? "ADMIN" : "MEMBER";
    const created: MockInvitation = {
      id: `inv-${invitationStore.length + 1}`,
      organizationId: params.id as string,
      email,
      role: invitationRole,
      status: "PENDING",
      expiresAt,
      acceptedAt: null,
      revokedAt: null,
      createdAt: now.toISOString(),
      invitedBy: { id: mockUserId, email: "owner@test.dev" },
    };
    invitationStore.push(created);
    return HttpResponse.json(
      {
        id: created.id,
        email: created.email,
        role: created.role,
        status: created.status,
        expiresAt: created.expiresAt,
        createdAt: created.createdAt,
      },
      { status: 201 },
    );
  }),

  http.get(`${API_BASE}/organization/:id/invitations`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.id === "member-org") {
      return HttpResponse.json(
        { message: "Only organization admins can view invitations.", statusCode: 403 },
        { status: 403 },
      );
    }
    const now = new Date();
    const invitations = invitationStore
      .filter((i) => i.organizationId === params.id)
      .map((i) => ({
        ...i,
        status:
          i.status === "PENDING" && new Date(i.expiresAt) <= now ? "EXPIRED" : i.status,
      }));
    return HttpResponse.json({ invitations });
  }),

  http.delete(`${API_BASE}/organization/:id/invitations/:invitationId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    const invitation = invitationStore.find((i) => i.id === params.invitationId);
    if (!invitation) {
      return HttpResponse.json({ message: "Invitation not found.", statusCode: 404 }, { status: 404 });
    }
    if (params.id === "admin-org" && invitation.role !== "MEMBER") {
      return HttpResponse.json(
        { message: "Admins can only revoke MEMBER invitations.", statusCode: 403 },
        { status: 403 },
      );
    }
    if (invitation.status === "REVOKED") {
      return HttpResponse.json({ id: invitation.id, status: "REVOKED" });
    }
    if (invitation.status === "ACCEPTED") {
      return HttpResponse.json(
        { message: "An accepted invitation cannot be revoked.", statusCode: 409 },
        { status: 409 },
      );
    }
    if (new Date(invitation.expiresAt) <= new Date()) {
      return HttpResponse.json(
        { message: "An expired invitation cannot be revoked.", statusCode: 409 },
        { status: 409 },
      );
    }
    invitation.status = "REVOKED";
    invitation.revokedAt = new Date().toISOString();
    return HttpResponse.json({ id: invitation.id, status: "REVOKED" });
  }),

  // Accept an invitation. The mock echoes the backend contract; a valid raw
  // token is pre-registered via seedInvitationToken().
  http.post(`${API_BASE}/invitations/accept`, async ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    const body = (await request.json()) as { token?: string };
    const invitation = invitationStore.find((i) => i.rawToken && i.rawToken === body.token);
    if (!invitation) {
      return HttpResponse.json(
        { message: "Invitation not found or invalid.", statusCode: 404 },
        { status: 404 },
      );
    }
    if (invitation.status === "ACCEPTED") {
      return HttpResponse.json(
        { message: "This invitation has already been accepted.", statusCode: 409 },
        { status: 409 },
      );
    }
    if (invitation.status === "REVOKED") {
      return HttpResponse.json(
        { message: "This invitation has been revoked.", statusCode: 409 },
        { status: 409 },
      );
    }
    if (new Date(invitation.expiresAt) <= new Date()) {
      return HttpResponse.json(
        { message: "This invitation has expired.", statusCode: 409 },
        { status: 409 },
      );
    }
    // Email must match the authenticated account (mock user is owner@test.dev).
    if (invitation.email !== "owner@test.dev") {
      return HttpResponse.json(
        { message: "This invitation was sent to a different email address.", statusCode: 403 },
        { status: 403 },
      );
    }
    invitation.status = "ACCEPTED";
    invitation.acceptedAt = new Date().toISOString();
    return HttpResponse.json({
      message: "Invitation accepted successfully.",
      organization: { id: invitation.organizationId, name: "Acme Corp", slug: "acme-corp" },
      role: invitation.role,
      acceptedAt: invitation.acceptedAt,
    });
  }),
];

