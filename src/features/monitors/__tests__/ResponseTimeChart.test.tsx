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
import type { MonitorTimeSeriesResponse, StatsPeriod } from "@/types/api";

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
    // Monitor created ~5 buckets ago (24h/900s): timeline must not reach
    // before that boundary, but the possible buckets since then exist.
    const createdAt = new Date(bucketTime("24h", 5) + 60_000).toISOString();
    const ts = timeseriesWith("24h", [{ ago: 4, averageResponseTime: 120, failed: 0, checks: 2 }]);
    const buckets = buildChartBuckets(ts, "24h", createdAt);
    expect(buckets.length).toBeLessThanOrEqual(5);
    // First bucket is at or after the creation boundary.
    expect(buckets[0].time).toBeGreaterThanOrEqual(bucketTime("24h", 5));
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
