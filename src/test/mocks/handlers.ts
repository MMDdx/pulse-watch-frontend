import { http, HttpResponse } from "msw";

export const API_BASE = "https://pulsewatch-wviv.onrender.com";

export const mockUserId = "11111111-ece4-412b-81f6-2724c9805569";

export const mockToken =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMTExMTExMS1lY2U0LTQxMmItODFmNi0yNzI0Yzk4MDU1NjkiLCJlbWFpbCI6Im93bmVyQHRlc3QuZGV2IiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE5MDAwMDAwMDB9.sig";

/** Returns a 401 response unless the request carries the mock bearer token. */
function requireAuth(request: Request) {
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${mockToken}`
    ? null
    : HttpResponse.json(
        { message: "Unauthorized", error: "Unauthorized", statusCode: 401 },
        { status: 401 },
      );
}

export const organizationId = "org-1";

/** Per-org mocked roles for GET /organization/:id → currentUserRole.
 * Tests override via setMockOrganizationRole(). */
const mockOrganizationRoles = new Map<string, string>([["org-1", "OWNER"]]);

export function setMockOrganizationRole(orgId: string, role: string): void {
  mockOrganizationRoles.set(orgId, role);
}
export const monitorId = "mon-1";
export const incidentId = "inc-1";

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
      currentUserRole: mockOrganizationRoles.get(params.id as string) ?? "OWNER",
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
  http.get(`${API_BASE}/organizations/:organizationId/monitors`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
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

  http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    // Two 15-minute buckets with a short gap, exercising the chart renderer.
    const now = Math.floor(Date.now() / 900000) * 900000;
    return HttpResponse.json({
      period: "24h",
      bucketSeconds: 900,
      points: [
        { bucket: new Date(now - 3600000).toISOString(), averageResponseTime: 110, checks: 4, failed: 0 },
        { bucket: new Date(now - 1800000).toISOString(), averageResponseTime: 140, checks: 4, failed: 1 },
        { bucket: new Date(now).toISOString(), averageResponseTime: 125, checks: 2, failed: 0 },
      ],
    });
  }),

  // ----- incidents -----
  http.get(`${API_BASE}/incident/:organizationId`, ({ request }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    return HttpResponse.json([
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
    ]);
  }),

  http.get(`${API_BASE}/incident/:organizationId/:incidentId`, ({ request, params }) => {
    const denied = requireAuth(request);
    if (denied) return denied;
    if (params.incidentId !== incidentId) {
      return HttpResponse.json({ message: "Incident not found.", statusCode: 404 }, { status: 404 });
    }
    // Detail response has no monitor object (matches backend behavior).
    return HttpResponse.json({
      id: incidentId,
      monitorId,
      title: "Primary API outage",
      status: "OPEN",
      startedAt: new Date().toISOString(),
      resolvedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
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
];
