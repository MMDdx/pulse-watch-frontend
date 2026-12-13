import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/test/mocks/server";
import { API_BASE } from "@/test/mocks/handlers";
import { renderAtRoute, authenticate, clearAuthentication } from "@/test/test-utils";
import MonitorDetailPage, {
  autoRefreshIntervalMs,
} from "@/features/monitors/pages/MonitorDetailPage";
import { monitorId, organizationId } from "@/test/mocks/handlers";

function setup() {
  return renderAtRoute(
    [{ path: "/app/:organizationId/monitors/:monitorId", element: <MonitorDetailPage /> }],
    `/app/${organizationId}/monitors/${monitorId}`,
  );
}

/** Monitor fixture body shared by the handler overrides below. */
const monitorBody = (status: "ACTIVE" | "PAUSED", intervalSeconds = 60) => ({
  id: monitorId,
  organizationId,
  name: "Primary API",
  url: "https://api.acme.dev/health",
  type: "HTTP",
  intervalSeconds,
  timeoutSeconds: 10,
  status,
  consecutiveFailures: status === "PAUSED" ? 6 : 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

// File-level safety: a failed assertion must never leave fake timers or
// spies active for the tests that follow.
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("autoRefreshIntervalMs policy", () => {
  it("uses (intervalSeconds + 5) * 1000 clamped to [10s, 60s]", () => {
    expect(autoRefreshIntervalMs(5)).toBe(10_000); // floor
    expect(autoRefreshIntervalMs(60)).toBe(60_000); // (60+5)s → clamped to 60s
    expect(autoRefreshIntervalMs(120)).toBe(60_000); // cap
    expect(autoRefreshIntervalMs(30)).toBe(35_000); // unclamped
    expect(autoRefreshIntervalMs(null)).toBe(60_000); // unknown → default 60s
    expect(autoRefreshIntervalMs(undefined)).toBe(60_000);
  });
});

describe("MonitorDetailPage auto-refresh", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("periodically refetches timeseries/stats/checks/monitor for an ACTIVE monitor", async () => {
    const counts = { monitor: 0, checks: 0, stats: 0, timeseries: 0 };
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId`, () => {
        counts.monitor += 1;
        return HttpResponse.json(monitorBody("ACTIVE"));
      }),
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/checks`, () => {
        counts.checks += 1;
        return HttpResponse.json({
          data: [
            {
              id: "check-1",
              monitorId,
              status: "SUCCESS",
              statusCode: 200,
              responseTime: 120,
              errorMessage: null,
              checkedAt: new Date().toISOString(),
            },
          ],
          total: 1,
          limit: 20,
          totalPages: 1,
        });
      }),
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/stats`, () => {
        counts.stats += 1;
        return HttpResponse.json({
          period: "24h",
          totalChecks: 100,
          successfulChecks: 95,
          failedChecks: 5,
          uptimePercentage: 95,
          averageResponseTime: 130.5,
        });
      }),
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
        () => {
          counts.timeseries += 1;
          return HttpResponse.json({
            period: "24h",
            bucketSeconds: 900,
            points: [
              {
                bucket: new Date(Date.now() - 900_000).toISOString(),
                averageResponseTime: 125,
                failed: 0,
                checks: 5,
              },
            ],
          });
        },
      ),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    // Initial load: every query fetched exactly once.
    await vi.advanceTimersByTimeAsync(0);
    await screen.findByText("Primary API");
    expect(counts).toEqual({ monitor: 1, checks: 1, stats: 1, timeseries: 1 });

    // One polling cycle later (60s interval for a 60s monitor): every query
    // refetched on its own — no manual refresh, no Run check.
    await vi.advanceTimersByTimeAsync(65_000);
    expect(counts.monitor).toBeGreaterThanOrEqual(2);
    expect(counts.checks).toBeGreaterThanOrEqual(2);
    expect(counts.stats).toBeGreaterThanOrEqual(2);
    expect(counts.timeseries).toBeGreaterThanOrEqual(2);
  });

  it("stops periodic polling when the monitor is PAUSED", async () => {
    const counts = { monitor: 0, checks: 0, stats: 0, timeseries: 0 };
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId`, () => {
        counts.monitor += 1;
        return HttpResponse.json(monitorBody("PAUSED"));
      }),
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/checks`, () => {
        counts.checks += 1;
        return HttpResponse.json({ data: [], total: 0, limit: 20, totalPages: 1 });
      }),
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/stats`, () => {
        counts.stats += 1;
        return HttpResponse.json({
          period: "24h",
          totalChecks: 0,
          successfulChecks: 0,
          failedChecks: 0,
          uptimePercentage: null,
          averageResponseTime: null,
        });
      }),
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
        () => {
          counts.timeseries += 1;
          return HttpResponse.json({ period: "24h", bucketSeconds: 900, points: [] });
        },
      ),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    expect(await screen.findByText("Primary API")).toBeInTheDocument();
    expect(await screen.findByText("⏸ Paused")).toBeInTheDocument();

    // No polling while PAUSED: even after two full cycles, nothing refetches.
    await vi.advanceTimersByTimeAsync(130_000);
    expect(counts).toEqual({ monitor: 1, checks: 1, stats: 1, timeseries: 1 });
  });

  it("updates the chart when a new scheduled check lands in an existing bucket", async () => {
    // The timeseries endpoint reports 5 checks in the latest bucket; after
    // one polling cycle the backend aggregates one more scheduled check into
    // the SAME bucket (checks: 6) — the same period stays selected and no
    // manual refresh happens, yet the chart data is refetched.
    const calls: Array<{ period: string | null; checks: number }> = [];
    server.use(
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
        ({ request }) => {
          const period = new URL(request.url).searchParams.get("period");
          const checks = calls.length === 0 ? 5 : 6;
          calls.push({ period, checks });
          return HttpResponse.json({
            period: period ?? "24h",
            bucketSeconds: 900,
            points: [
              {
                bucket: new Date(Date.now() - 900_000).toISOString(),
                averageResponseTime: 125,
                failed: 0,
                checks,
              },
            ],
          });
        },
      ),
    );

    vi.useFakeTimers({ shouldAdvanceTime: true });
    setup();
    await screen.findByText("Primary API");
    expect(calls).toEqual([{ period: "24h", checks: 5 }]);

    // One polling cycle: the bucket refetched — now containing 6 checks.
    await vi.advanceTimersByTimeAsync(65_000);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(calls[1]).toEqual({ period: "24h", checks: 6 });
    // The selected period never changed — still the 24h query.
    expect(calls.every((call) => call.period === "24h")).toBe(true);
  });

  it("switching period refetches the timeseries with the correct query key", async () => {
    const user = userEvent.setup();
    const seenPeriods: string[] = [];
    server.use(
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
        ({ request }) => {
          seenPeriods.push(new URL(request.url).searchParams.get("period") ?? "24h");
          return HttpResponse.json({ period: "24h", bucketSeconds: 900, points: [] });
        },
      ),
    );
    setup();
    await screen.findByText("Primary API");
    expect(seenPeriods).toContain("24h");
    // Switch to 7d.
    await user.click(screen.getByRole("combobox", { name: /statistics period/i }));
    await user.click(screen.getByRole("option", { name: /last 7 days/i }));
    // The 7d timeseries query is fetched (and remains the selected period).
    expect(await screen.findByText(/no check data for the last 7 days/i)).toBeInTheDocument();
    expect(seenPeriods).toContain("7d");
    expect(seenPeriods).not.toContain("1h");
  });
});

describe("MonitorDetailPage manual check", () => {
  beforeEach(() => {
    clearAuthentication();
    authenticate();
  });

  it("a 202 response alone never fabricates a check result", async () => {
    // Manual check POST answers 202, but the check history stays empty: the
    // UI must not invent a check or flip any status from the 202 alone.
    server.use(
      http.get(`${API_BASE}/organizations/:organizationId/monitors/:monitorId/checks`, () =>
        HttpResponse.json({ data: [], total: 0, limit: 20, totalPages: 1 }),
      ),
    );
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    await user.click(screen.getByRole("button", { name: /run check/i }));
    expect(await screen.findByText(/manual check queued successfully/i)).toBeInTheDocument();
    // No fabricated check row/status appears from the 202.
    expect(screen.queryByText(/SUCCESS/)).not.toBeInTheDocument();
    expect(screen.getByText(/no checks recorded yet/i)).toBeInTheDocument();
  });

  it("a persisted manual check refreshes the chart data", { timeout: 15_000 }, async () => {
    // The manual check lands after one polling tick: the checks endpoint
    // returns a record newer than the submission timestamp, which ends the
    // polling and invalidates all monitor queries (incl. timeseries).
    let checkCalls = 0;
    server.use(
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/checks`,
        () => {
          checkCalls += 1;
          const data =
            checkCalls >= 2
              ? [
                  {
                    id: "check-2",
                    monitorId,
                    status: "SUCCESS",
                    statusCode: 200,
                    responseTime: 99,
                    errorMessage: null,
                    checkedAt: new Date(Date.now() + 5_000).toISOString(),
                  },
                  {
                    id: "check-1",
                    monitorId,
                    status: "SUCCESS",
                    statusCode: 200,
                    responseTime: 120,
                    errorMessage: null,
                    checkedAt: new Date().toISOString(),
                  },
                ]
              : [
                  {
                    id: "check-1",
                    monitorId,
                    status: "SUCCESS",
                    statusCode: 200,
                    responseTime: 120,
                    errorMessage: null,
                    checkedAt: new Date().toISOString(),
                  },
                ];
          return HttpResponse.json({ data, total: data.length, limit: 20, totalPages: 1 });
        },
      ),
    );
    const timeseriesCalls: number[] = [];
    server.use(
      http.get(
        `${API_BASE}/organizations/:organizationId/monitors/:monitorId/timeseries`,
        () => {
          timeseriesCalls.push(Date.now());
          return HttpResponse.json({
            period: "24h",
            bucketSeconds: 900,
            points: [
              {
                bucket: new Date(Date.now() - 900_000).toISOString(),
                averageResponseTime: 125,
                failed: 0,
                checks: 2,
              },
            ],
          });
        },
      ),
    );
    const user = userEvent.setup();
    setup();
    await screen.findByText("Primary API");
    const timeseriesBefore = timeseriesCalls.length;
    await user.click(screen.getByRole("button", { name: /run check/i }));
    // The persisted check appears via the 3s polling (real timers, roomy
    // timeout): it shows both in the latest-check card and the history table.
    const matches = await screen.findAllByText(/99ms/, { exact: false }, { timeout: 8000 });
    expect(matches.length).toBeGreaterThanOrEqual(1);
    // The timeseries query was invalidated and refetched too.
    expect(timeseriesCalls.length).toBeGreaterThan(timeseriesBefore);
  });

  it("clears the polling interval on unmount", async () => {
    const clearSpy = vi.spyOn(window, "clearInterval");
    const user = userEvent.setup();
    const { unmount } = setup();
    await screen.findByText("Primary API");
    await user.click(screen.getByRole("button", { name: /run check/i }));
    // StrictMode renders the toast twice; either instance proves it fired.
    expect(
      (await screen.findAllByText(/manual check queued successfully/i)).length,
    ).toBeGreaterThan(0);
    unmount();
    // The unmount cleanup cleared the manual-check polling interval.
    expect(clearSpy).toHaveBeenCalled();
  });
});
