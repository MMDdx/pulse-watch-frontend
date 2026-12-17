import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import {
  ResponseTimeChart,
  buildChartBuckets,
  bucketTooltipLines,
  BUCKET_SECONDS,
} from "@/features/monitors/components/ResponseTimeChart";
import { renderWithProviders } from "@/test/test-utils";
import {
  readPendingInvitationToken,
  storePendingInvitationToken,
  clearPendingInvitationToken,
} from "@/features/organizations/lib/pending-invitation-token";
import type { MonitorTimeSeriesResponse, StatsPeriod, MonitorCheck } from "@/types/api";

/** jsdom lacks ResizeObserver, which ResponsiveContainer needs to size itself. */
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}

// ResponsiveContainer measures 0×0 in jsdom and renders nothing; recharts
// charts also accept explicit width/height props. Inject them so the paths
// and bars can be inspected.
vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  const { cloneElement, isValidElement } = await import("react");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children as React.ReactElement<{ width?: number; height?: number }>, {
            width: 800,
            height: 200,
          })
        : children,
  };
});

/** Boundary-aligned timestamp for a bucket index counted back from now. */
function bucketTime(period: StatsPeriod, bucketsAgo: number): number {
  const bucketMs = BUCKET_SECONDS[period] * 1000;
  const last = Math.floor(Date.now() / bucketMs) * bucketMs;
  return last - bucketsAgo * bucketMs;
}

function timeseriesWith(
  period: StatsPeriod,
  points: Array<{ ago: number; averageResponseTime: number | null; failed: number; checks: number }>,
): MonitorTimeSeriesResponse {
  return {
    period,
    bucketSeconds: BUCKET_SECONDS[period],
    points: points.map((p) => ({
      bucket: new Date(bucketTime(period, p.ago)).toISOString(),
      averageResponseTime: p.averageResponseTime,
      failed: p.failed,
      checks: p.checks,
    })),
  };
}

describe("buildChartBuckets — generated timeline", () => {
  it("bucket sizes match the backend DATE_BIN aggregation for every period", () => {
    expect(BUCKET_SECONDS["1h"]).toBe(60);
    expect(BUCKET_SECONDS["24h"]).toBe(900);
    expect(BUCKET_SECONDS["7d"]).toBe(7200);
  });

  it("fills a single missing bucket between two populated ones", () => {
    // Buckets ago=2 and ago=0 have checks; ago=1 was never returned by the
    // backend (no checks ran) — it must exist in the chart data as an empty
    // bucket, not be skipped by the line.
    const ts = timeseriesWith("24h", [
      { ago: 2, averageResponseTime: 120, failed: 0, checks: 3 },
      { ago: 0, averageResponseTime: 130, failed: 0, checks: 4 },
    ]);
    const buckets = buildChartBuckets(ts, "24h");
    const gap = buckets.find((b) => b.time === bucketTime("24h", 1));
    expect(gap).toEqual({
      time: bucketTime("24h", 1),
      responseTime: null,
      failed: 0,
      checks: 0,
      successful: 0,
    });
    // The populated buckets kept their real values.
    expect(buckets.find((b) => b.time === bucketTime("24h", 2))).toMatchObject({
      responseTime: 120,
      checks: 3,
    });
  });

  it("fills multiple consecutive missing buckets", () => {
    const ts = timeseriesWith("24h", [
      { ago: 4, averageResponseTime: 120, failed: 0, checks: 3 },
      { ago: 0, averageResponseTime: 130, failed: 0, checks: 4 },
    ]);
    const buckets = buildChartBuckets(ts, "24h");
    for (const ago of [3, 2, 1]) {
      const gap = buckets.find((b) => b.time === bucketTime("24h", ago));
      expect(gap).toMatchObject({ checks: 0, responseTime: null, failed: 0, successful: 0 });
    }
  });

  it("keeps failed-only buckets distinct from empty buckets", () => {
    const ts = timeseriesWith("24h", [
      { ago: 1, averageResponseTime: null, failed: 3, checks: 3 },
      { ago: 0, averageResponseTime: 130, failed: 0, checks: 4 },
    ]);
    const buckets = buildChartBuckets(ts, "24h");
    const failedOnly = buckets.find((b) => b.time === bucketTime("24h", 1));
    expect(failedOnly).toMatchObject({ checks: 3, failed: 3, successful: 0, responseTime: null });
    // An empty generated bucket somewhere in the past: checks === 0.
    const empty = buckets.find((b) => b.checks === 0);
    expect(empty).toBeDefined();
    expect(empty?.failed).toBe(0);
  });

  it("does not generate buckets before the monitor was created", () => {
    // Monitor created 60 s into the ago=5 bucket (24h/900s): the timeline
    // starts at that containing bucket and never reaches earlier.
    const createdAt = new Date(bucketTime("24h", 5) + 60_000).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 4, averageResponseTime: 120, failed: 0, checks: 2 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    // ago=5 … ago=0 = 6 possible buckets, starting at the containing one.
    expect(buckets.length).toBeLessThanOrEqual(6);
    expect(buckets[0].time).toBe(bucketTime("24h", 5));
    expect(buckets.every((b) => b.time >= bucketTime("24h", 5))).toBe(true);
  });

  it("includes the partial first bucket: monitor created mid-bucket", () => {
    // Created 300 s into the ago=2 bucket (24h → 900 s buckets). Checks
    // after that moment belong to the ago=2 bucket, so the timeline must
    // START at the containing boundary, not the next one (the Math.ceil
    // behavior this fix replaces).
    const createdAt = new Date(bucketTime("24h", 2) + 300_000).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 2, averageResponseTime: 120, failed: 0, checks: 1 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets[0].time).toBe(bucketTime("24h", 2));
    // The boundary one bucket earlier is NOT generated.
    expect(buckets[0].time - 900_000).toBe(bucketTime("24h", 3));
    expect(buckets.every((b) => b.time >= bucketTime("24h", 2))).toBe(true);
  });

  it("keeps the exact boundary when the monitor was created on one", () => {
    // Created exactly at the ago=2 boundary: first bucket IS that boundary.
    const createdAt = new Date(bucketTime("24h", 2)).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 2, averageResponseTime: 120, failed: 0, checks: 1 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets[0].time).toBe(bucketTime("24h", 2));
    expect(buckets.every((b) => b.time >= bucketTime("24h", 2))).toBe(true);
  });

  it("keeps the containing bucket when created just before the next boundary", () => {
    // Created 1 s before the ago=1 boundary: still inside the ago=2 bucket.
    const createdAt = new Date(bucketTime("24h", 1) - 1_000).toISOString();
    const ts = timeseriesWith("24h", []);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets[0].time).toBe(bucketTime("24h", 2));
  });

  it("merges real check data in the partial first bucket", () => {
    // A check ran seconds after a mid-bucket creation — its bucket is the
    // partial one and must carry the actual server point, not an empty row.
    const createdAt = new Date(bucketTime("24h", 3) + 600_000).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 3, averageResponseTime: 210, failed: 1, checks: 4 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets[0]).toMatchObject({
      time: bucketTime("24h", 3),
      responseTime: 210,
      checks: 4,
      failed: 1,
      successful: 3,
    });
  });

  it("buckets after a partial first bucket with no checks render empty", () => {
    // Only the partial first bucket has data; later generated buckets with
    // no server point are null/zero — never fabricated.
    const createdAt = new Date(bucketTime("24h", 2) + 300_000).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 2, averageResponseTime: 120, failed: 0, checks: 2 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets[0]).toMatchObject({ checks: 2, responseTime: 120 });
    for (const b of buckets.slice(1)) {
      expect(b).toMatchObject({ checks: 0, responseTime: null, failed: 0, successful: 0 });
    }
  });

  it("starts at the containing boundary for every period (1h, 24h, 7d)", () => {
    for (const period of ["1h", "24h", "7d"] as StatsPeriod[]) {
      const bucketMs = BUCKET_SECONDS[period] * 1000;
      // Created 40 % into the ago=2 bucket of each period.
      const createdAt = new Date(bucketTime(period, 2) + 0.4 * bucketMs).toISOString();
      const ts: MonitorTimeSeriesResponse = {
        period,
        bucketSeconds: BUCKET_SECONDS[period],
        points: [
          {
            bucket: new Date(bucketTime(period, 2)).toISOString(),
            averageResponseTime: 100,
            failed: 0,
            checks: 1,
          },
        ],
      };
      const buckets = buildChartBuckets(ts, period, createdAt);
      expect(buckets[0].time).toBe(bucketTime(period, 2));
      // The check in the partial bucket survived the merge.
      expect(buckets[0]).toMatchObject({ checks: 1, responseTime: 100 });
      // No bucket reaches before the containing boundary.
      expect(buckets.every((b) => b.time >= bucketTime(period, 2))).toBe(true);
    }
  });

  it("generates the full bucket count for each period when the monitor predates it", () => {
    const old = "2020-01-01T00:00:00Z";
    const expectedCounts: Record<StatsPeriod, number> = { "1h": 60, "24h": 96, "7d": 84 };
    for (const period of ["1h", "24h", "7d"] as StatsPeriod[]) {
      const ts: MonitorTimeSeriesResponse = {
        period,
        bucketSeconds: BUCKET_SECONDS[period],
        points: [],
      };
      const buckets = buildChartBuckets(ts, period, old);
      expect(buckets.length).toBe(expectedCounts[period]);
      // Every bucket aligned to the backend's DATE_BIN boundaries.
      for (const b of buckets) {
        expect(b.time % (BUCKET_SECONDS[period] * 1000)).toBe(0);
      }
    }
  });

  it("empty buckets never carry a zero response time", () => {
    // Generate a stretch of empties and assert responseTime stays null —
    // never 0, which would read as "0 ms response" on the chart.
    const ts = timeseriesWith("24h", [{ ago: 0, averageResponseTime: 130, failed: 0, checks: 4 }]);
    const buckets = buildChartBuckets(ts, "24h");
    const empties = buckets.filter((b) => b.checks === 0);
    expect(empties.length).toBeGreaterThan(0);
    for (const b of empties) {
      expect(b.responseTime).toBeNull();
    }
  });

  it("an entirely empty dataset yields only empty buckets", () => {
    const ts: MonitorTimeSeriesResponse = { period: "1h", bucketSeconds: 60, points: [] };
    const buckets = buildChartBuckets(ts, "1h", "2020-01-01T00:00:00Z");
    expect(buckets.length).toBe(60);
    expect(buckets.every((b) => b.checks === 0 && b.responseTime === null)).toBe(true);
  });
});

describe("ResponseTimeChart rendering", () => {
  it("shows the no-data message when there are no checks at all", () => {
    renderWithProviders(
      <ResponseTimeChart timeseries={{ period: "24h", bucketSeconds: 900, points: [] }} period="24h" />,
    );
    expect(screen.getByText(/no check data for the last 24 hours/i)).toBeInTheDocument();
  });

  it("does not crash when the timeseries request is still pending (undefined)", () => {
    // Loading state: no timeseries yet, no fallback checks either.
    const { container } = renderWithProviders(<ResponseTimeChart timeseries={undefined} period="24h" />);
    expect(container.textContent).not.toBeNull();
    // The no-data message is shown rather than a crash or a fabricated chart.
    expect(screen.getByText(/no check data/i)).toBeInTheDocument();
  });

  it("places fallback points on the time axis by checkedAt, most recent last", () => {
    // The fallback path reverses the newest-first check list and maps each
    // check to its checkedAt timestamp — the x axis is time-scaled
    // (dataMin→dataMax), NOT evenly spaced by check index. Checks at
    // −2h, −2h+10s and −10s must place the two 10s-apart points at
    // nearly identical x while the 2h-old point sits ~750px away.
    const checks: MonitorCheck[] = [
      {
        id: "chk-new",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 110,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 10_000).toISOString(),
      },
      {
        id: "chk-mid",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 150,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 2 * 3_600_000 + 10_000).toISOString(),
      },
      {
        id: "chk-old",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 140,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      },
    ];
    const { container } = renderWithProviders(
      <ResponseTimeChart
        timeseries={undefined}
        fallbackChecks={checks}
        period="24h"
        fallbackError={false}
      />,
    );
    // Every number in the path that follows an M/L/C/S command.
    const path = container.querySelector(".recharts-area-curve")?.getAttribute("d") ?? "";
    expect(path).not.toBe("");
    const xs = Array.from(path.matchAll(/[MLCS](-?[\d.]+),/g)).map((m) => Number(m[1]));
    expect(xs.length).toBeGreaterThanOrEqual(3);
    const [newest, mid, oldest] = [xs[xs.length - 1], xs[xs.length - 2], xs[0]];
    // The 10s-apart pair (old+mid) collapse to nearly the same x…
    expect(Math.abs(oldest - mid)).toBeLessThan(4);
    // …while the 2h gap spans hundreds of px. Even spacing by index would
    // give the same ~250px for both pairs — the 3× ratio proves the axis
    // positions points by their timestamps, not their index.
    expect(newest - oldest).toBeGreaterThan(3 * Math.abs(oldest - mid));
    // The newest-first input order was reversed: the last path x is the
    // newest check (smallest checkedAt distance to now → rightmost).
    expect(newest).toBeGreaterThan(oldest);
  });

  it("renders raw checks through the fallback path when the timeseries is missing", () => {
    // Older deployments without the timeseries endpoint: raw check records
    // (most recent first) render as individual points on a time axis.
    const checks: MonitorCheck[] = [
      {
        id: "chk-1",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 110,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 60_000).toISOString(),
      },
      {
        id: "chk-2",
        monitorId: "mon-1",
        status: "FAILURE",
        statusCode: 503,
        responseTime: 140,
        errorMessage: "upstream error",
        checkedAt: new Date(Date.now() - 120_000).toISOString(),
      },
    ];
    const { container } = renderWithProviders(
      <ResponseTimeChart
        timeseries={undefined}
        fallbackChecks={checks}
        period="24h"
        fallbackError={false}
      />,
    );
    expect(screen.queryByText(/no check data/i)).not.toBeInTheDocument();
    // The fallback points feed the same area chart.
    expect(container.querySelector(".recharts-area-curve")).not.toBeNull();
    // Fallback mode has no server buckets, so the check-volume bar chart is
    // absent (no per-bucket counts to stack).
    expect(container.querySelectorAll(".recharts-bar-rectangle").length).toBe(0);
  });

  it("shows the fallback error message when the timeseries request failed", () => {
    // fallbackError=true with one raw check available: the chart still draws
    // the fallback points, and the footnote surfaces the endpoint failure
    // instead of presenting the fallback as a normal deployment mode.
    const checks: MonitorCheck[] = [
      {
        id: "chk-1",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 110,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 60_000).toISOString(),
      },
    ];
    renderWithProviders(
      <ResponseTimeChart
        timeseries={undefined}
        fallbackChecks={checks}
        period="24h"
        fallbackError={true}
      />,
    );
    expect(screen.getByText(/time-series endpoint unavailable/i)).toBeInTheDocument();
  });

  it("labels the fallback mode as individual checks, not period statistics", () => {
    const checks: MonitorCheck[] = [
      {
        id: "chk-1",
        monitorId: "mon-1",
        status: "SUCCESS",
        statusCode: 200,
        responseTime: 110,
        errorMessage: null,
        checkedAt: new Date(Date.now() - 60_000).toISOString(),
      },
    ];
    renderWithProviders(
      <ResponseTimeChart
        timeseries={undefined}
        fallbackChecks={checks}
        period="24h"
        fallbackError={false}
      />,
    );
    expect(
      screen.getByText(/latest individual checks \(no time-series endpoint/i),
    ).toBeInTheDocument();
  });

  it("renders a chart with a gap when only the newest bucket has checks", () => {
    // One real check now, everything before it missing: the chart renders
    // (real data exists) even though most buckets are empty.
    const ts = timeseriesWith("24h", [{ ago: 0, averageResponseTime: 130, failed: 0, checks: 4 }]);
    const { container } = renderWithProviders(<ResponseTimeChart timeseries={ts} period="24h" />);
    expect(screen.queryByText(/no check data/i)).not.toBeInTheDocument();
    // The area path exists — empty buckets render as a gap, not a blank card.
    expect(container.querySelector(".recharts-area-curve")).not.toBeNull();
  });

  it("does not bridge all-failed buckets — the Area has connectNulls disabled", () => {
    // ago=2 ok, ago=1 all-failed (null), ago=0 ok: two sub-paths, not one.
    const ts = timeseriesWith("24h", [
      { ago: 2, averageResponseTime: 120, failed: 0, checks: 3 },
      { ago: 1, averageResponseTime: null, failed: 3, checks: 3 },
      { ago: 0, averageResponseTime: 130, failed: 1, checks: 4 },
    ]);
    const { container } = renderWithProviders(<ResponseTimeChart timeseries={ts} period="24h" />);
    const curves = container.querySelectorAll(".recharts-area-curve");
    expect(curves.length).toBeGreaterThan(0);
    const joined = Array.from(curves)
      .map((p) => p.getAttribute("d") ?? "")
      .join(" ");
    const moveCount = (joined.match(/M/g) ?? []).length;
    expect(moveCount).toBeGreaterThanOrEqual(2);
  });

  it("renders a stacked check-volume bar chart below the response-time chart", () => {
    const ts = timeseriesWith("24h", [{ ago: 0, averageResponseTime: 130, failed: 1, checks: 4 }]);
    const { container } = renderWithProviders(<ResponseTimeChart timeseries={ts} period="24h" />);
    const bars = container.querySelectorAll(".recharts-bar-rectangle");
    expect(bars.length).toBeGreaterThan(0);
    expect(screen.getByText(/check volume per bucket/i)).toBeInTheDocument();
  });
});

describe("bucketTooltipLines", () => {
  it("labels an empty bucket distinctly from an all-failed bucket", () => {
    // Empty bucket: no checks recorded — nothing else.
    expect(bucketTooltipLines(null, 0, 0)).toEqual(["No checks recorded in this bucket"]);
    // All-failed bucket: checks ran and every one failed.
    expect(bucketTooltipLines(null, 3, 3)).toEqual([
      "Avg response time: no successful checks",
      "Total checks: 3",
      "Successful: 0",
      "Failed: 3",
      "All checks in this bucket failed",
    ]);
  });

  it("tooltip lines always include totals, successful, failed, and average", () => {
    expect(bucketTooltipLines(120, 0, 3)).toEqual([
      "Avg response time: 120ms",
      "Total checks: 3",
      "Successful: 3",
      "Failed: 0",
    ]);
    expect(bucketTooltipLines(130, 1, 4)).toEqual([
      "Avg response time: 130ms",
      "Total checks: 4",
      "Successful: 3",
      "Failed: 1",
    ]);
  });

  it("omits counts when the backend did not supply them (fallback mode)", () => {
    expect(bucketTooltipLines(120)).toEqual(["Avg response time: 120ms"]);
    expect(bucketTooltipLines(null)).toEqual(["Avg response time: no successful checks"]);
  });
});

describe("pending-invitation-token", () => {
  beforeEach(() => {
    clearPendingInvitationToken();
  });

  it("round-trips store → read → clear through sessionStorage", () => {
    expect(readPendingInvitationToken()).toBeNull();
    storePendingInvitationToken("token-1");
    expect(readPendingInvitationToken()).toBe("token-1");
    expect(sessionStorage.getItem("pulsewatch.pendingInvitationToken")).toBe("token-1");
    clearPendingInvitationToken();
    expect(readPendingInvitationToken()).toBeNull();
    expect(sessionStorage.getItem("pulsewatch.pendingInvitationToken")).toBeNull();
  });

  it("falls back to memory when sessionStorage is unavailable", () => {
    const setItemSpy = vi.spyOn(sessionStorage, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const getItemSpy = vi.spyOn(sessionStorage, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    const removeItemSpy = vi.spyOn(sessionStorage, "removeItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    storePendingInvitationToken("memory-token");
    expect(readPendingInvitationToken()).toBe("memory-token");
    clearPendingInvitationToken();
    expect(readPendingInvitationToken()).toBeNull();

    setItemSpy.mockRestore();
    getItemSpy.mockRestore();
    removeItemSpy.mockRestore();
  });
});
