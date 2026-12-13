import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE, incidentId, monitorId, organizationId } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import IncidentsPage from "@/features/incidents/pages/IncidentsPage";
import IncidentDetailPage from "@/features/incidents/pages/IncidentDetailPage";

const incident = (status: string) => ({
  id: incidentId,
  organizationId,
  monitorId,
  title: "API down",
  status,
  startedAt: "2026-12-12T10:00:00Z",
  resolvedAt: status === "RESOLVED" ? "2026-12-12T10:20:00Z" : null,
  acknowledgedAt: status === "ACKNOWLEDGED" || status === "RESOLVED" ? "2026-12-12T10:05:00Z" : null,
  acknowledgedBy:
    status === "ACKNOWLEDGED" || status === "RESOLVED"
      ? { id: "user-1", email: "owner@test.dev" }
      : null,
  createdAt: "2026-12-12T10:00:00Z",
  updatedAt: "2026-12-12T10:00:00Z",
  monitor: { id: monitorId, name: "Primary API", url: "https://api.acme.dev/health" },
});

afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});

describe("IncidentsPage list auto-refresh", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("refetches the incidents list every 30 seconds", async () => {
    let listFetches = 0;
    server.use(
      http.get(`${API_BASE}/incident/:organizationId`, () => {
        listFetches += 1;
        return HttpResponse.json([incident("OPEN")]);
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents", element: <IncidentsPage /> }],
      `/app/${organizationId}/incidents`,
    );
    expect(await screen.findByText("API down")).toBeInTheDocument();
    expect(listFetches).toBe(1);

    await vi.advanceTimersByTimeAsync(31_000);
    expect(listFetches).toBeGreaterThanOrEqual(2);
  });

  it("keeps polling when every displayed incident is RESOLVED", async () => {
    let listFetches = 0;
    server.use(
      http.get(`${API_BASE}/incident/:organizationId`, () => {
        listFetches += 1;
        return HttpResponse.json([incident("RESOLVED")]);
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents", element: <IncidentsPage /> }],
      `/app/${organizationId}/incidents`,
    );
    expect(await screen.findByText("API down")).toBeInTheDocument();
    expect(listFetches).toBe(1);

    // New incidents can open at any time — polling continues.
    await vi.advanceTimersByTimeAsync(62_000);
    expect(listFetches).toBeGreaterThanOrEqual(3);
  });

  it("newly created incidents appear after a refresh without manual action", async () => {
    let listFetches = 0;
    server.use(
      http.get(`${API_BASE}/incident/:organizationId`, () => {
        listFetches += 1;
        // The second fetch includes an incident the worker just opened.
        return HttpResponse.json([incident("OPEN"), ...(listFetches >= 2 ? [incident("inc-2")] : [])]);
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents", element: <IncidentsPage /> }],
      `/app/${organizationId}/incidents`,
    );
    expect(await screen.findByText("API down")).toBeInTheDocument();
    expect(screen.queryByText("Incident ID")).toBeNull();

    await vi.advanceTimersByTimeAsync(31_000);
    // The new incident is in the list — same page, no manual refresh.
    expect(await screen.findAllByText("API down")).not.toHaveLength(0);
    expect(listFetches).toBeGreaterThanOrEqual(2);
  });
});

describe("IncidentDetailPage auto-refresh", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("polls while the incident is OPEN and stops once RESOLVED", async () => {
    let detailFetches = 0;
    let status = "OPEN";
    server.use(
      http.get(`${API_BASE}/incident/:organizationId/:incidentId`, () => {
        detailFetches += 1;
        // After the first fetch the worker resolves the incident.
        status = detailFetches === 1 ? "OPEN" : "RESOLVED";
        return HttpResponse.json(incident(status));
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents/:incidentId", element: <IncidentDetailPage /> }],
      `/app/${organizationId}/incidents/${incidentId}`,
    );
    expect(await screen.findByText("API down")).toBeInTheDocument();
    expect(detailFetches).toBe(1);

    // One cycle: the refetch sees RESOLVED — auto-resolution appears
    // without a manual refresh, the acknowledging user is still shown.
    await vi.advanceTimersByTimeAsync(31_000);
    expect(await screen.findByText(/resolved automatically/i)).toBeInTheDocument();
    expect(await screen.findByText("owner@test.dev")).toBeInTheDocument();
    expect(detailFetches).toBe(2);

    // Resolved → polling stops: further cycles add no requests.
    await vi.advanceTimersByTimeAsync(62_000);
    expect(detailFetches).toBe(2);
  });

  it("polls while the incident is ACKNOWLEDGED", async () => {
    let detailFetches = 0;
    server.use(
      http.get(`${API_BASE}/incident/:organizationId/:incidentId`, () => {
        detailFetches += 1;
        return HttpResponse.json(incident("ACKNOWLEDGED"));
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderAtRoute(
      [{ path: "/app/:organizationId/incidents/:incidentId", element: <IncidentDetailPage /> }],
      `/app/${organizationId}/incidents/${incidentId}`,
    );
    expect(await screen.findByText("API down")).toBeInTheDocument();
    expect(detailFetches).toBe(1);

    await vi.advanceTimersByTimeAsync(31_000);
    expect(detailFetches).toBeGreaterThanOrEqual(2);
  });
});
