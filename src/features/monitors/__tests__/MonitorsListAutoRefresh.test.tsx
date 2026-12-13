import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MonitorsPage from "@/features/monitors/pages/MonitorsPage";
import { monitorId, organizationId } from "@/test/mocks/handlers";

const monitor = (id: string, status: string, intervalSeconds: number) => ({
  id,
  organizationId,
  name: `Monitor ${id}`,
  url: "https://api.acme.dev/health",
  type: "HTTP",
  intervalSeconds,
  timeoutSeconds: 10,
  status,
  consecutiveFailures: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/monitors", element: <MonitorsPage /> }],
    `/app/${organizationId}/monitors`,
  );
}

afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});

describe("MonitorsPage list auto-refresh", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("polls the list while at least one monitor is ACTIVE (fastest interval)", async () => {
    let listFetches = 0;
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors`, () => {
        listFetches += 1;
        // One 30s ACTIVE monitor → polling every 35 s.
        return HttpResponse.json([monitor(monitorId, "ACTIVE", 30)]);
      }),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    expect(await screen.findByText("Monitor mon-1")).toBeInTheDocument();
    expect(listFetches).toBe(1);

    // One full polling cycle → the list refetched on its own.
    await vi.advanceTimersByTimeAsync(36_000);
    expect(listFetches).toBeGreaterThanOrEqual(2);
  });

  it("stops polling when every monitor is PAUSED", async () => {
    let listFetches = 0;
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors`, () => {
        listFetches += 1;
        return HttpResponse.json([monitor(monitorId, "PAUSED", 30)]);
      }),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    // The paused status renders; the list fetched exactly once.
    expect(await screen.findByText("⏸ Paused")).toBeInTheDocument();
    expect(listFetches).toBe(1);

    // Two polling cycles later — nothing refetched while all are PAUSED.
    await vi.advanceTimersByTimeAsync(80_000);
    expect(listFetches).toBe(1);
  });

  it("stops polling after the backend auto-pauses the last ACTIVE monitor", async () => {
    let listFetches = 0;
    let status = "ACTIVE";
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors`, () => {
        listFetches += 1;
        // After the first fetch, the backend has paused the monitor (auto-
        // pause after 6 consecutive failures).
        const currentStatus = listFetches === 1 ? "ACTIVE" : "PAUSED";
        status = currentStatus;
        return HttpResponse.json([monitor(monitorId, currentStatus, 30)]);
      }),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    expect(await screen.findByText("● Active")).toBeInTheDocument();
    expect(listFetches).toBe(1);

    // One cycle: the refetch sees PAUSED, re-evaluates, and polling halts.
    await vi.advanceTimersByTimeAsync(36_000);
    expect(await screen.findByText("⏸ Paused")).toBeInTheDocument();
    expect(listFetches).toBe(2);

    // Further cycles: no more requests.
    await vi.advanceTimersByTimeAsync(80_000);
    expect(listFetches).toBe(2);
    expect(status).toBe("PAUSED");
  });
});
